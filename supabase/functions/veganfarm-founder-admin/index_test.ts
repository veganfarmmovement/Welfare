import { assertEquals, assertMatch } from "jsr:@std/assert@1";

Deno.test({ name: "Deno Edge handler serves real HTTP and gates atomic financial RPCs", timeout: 15000 }, async () => {
  let failSessionCheck = false;
  let delaySettlementStart = false;
  let sessionValid = true;
  let postgrestClosed = false;
  let settlementAttempt: Record<string, unknown> = { id: "60000000-0000-0000-0000-000000000036", expense_id: "40000000-0000-0000-0000-000000000036", status: "processing", attempt_no: 1, evidence_path: null, evidence_sha256: null };
  let evidenceBytes = new Uint8Array();
  const calls: string[] = [];
  const postgrest = Deno.serve({ port: 0, onListen() {} }, async (req) => {
    const url = new URL(req.url);
    const rpc = url.pathname.split("/").pop() || "";
    calls.push(rpc);
    if (url.pathname.includes("/storage/v1/object/expense-settlement-evidence/")) {
      if (req.method === "POST") {
        evidenceBytes = new Uint8Array(await req.arrayBuffer());
        return Response.json({ Key: url.pathname.split("/expense-settlement-evidence/")[1] });
      }
      if (req.method === "GET" && evidenceBytes.length) return new Response(evidenceBytes, { headers: { "content-type": "application/pdf" } });
    }
    if (url.pathname === "/rest/v1/payout_settlement_attempts" && req.method === "GET") return Response.json(settlementAttempt);
    if (failSessionCheck && rpc === "vf_founder_gate_session_valid") {
      return Response.json({ message: "synthetic unavailable" }, { status: 503 });
    }
    if (delaySettlementStart && rpc === "vf_expense_settlement_start_atomic") await new Promise((resolve) => setTimeout(resolve, 9000));
    if (rpc === "vf_founder_gate_verify") return Response.json(true);
    if (rpc === "vf_founder_gate_session_valid") return Response.json(sessionValid);
    if (rpc === "vf_review_donation_atomic") {
      return Response.json({ id: "10000000-0000-0000-0000-000000000035", status: "verified" });
    }
    if (rpc === "vf_expense_settlement_start_atomic") return Response.json(settlementAttempt);
    if (rpc === "vf_expense_settlement_evidence_atomic") {
      const body = await req.json();
      settlementAttempt = { ...settlementAttempt, evidence_path: body.p_object_path, evidence_sha256: body.p_sha256, evidence_mime: body.p_mime, evidence_size: body.p_size };
      return Response.json(settlementAttempt);
    }
    if (rpc === "vf_expense_settlement_verify_atomic") {
      settlementAttempt = { ...settlementAttempt, status: "paid", payout_reference: "SYNTHETIC-SETTLEMENT-REF", verified_by_role: "founder", verified_at: new Date().toISOString() };
      return Response.json(settlementAttempt);
    }
    if (rpc === "vf_expense_settlement_fail_atomic") {
      settlementAttempt = { ...settlementAttempt, status: "failed" };
      return Response.json(settlementAttempt);
    }
    if (rpc === "vf_founder_gate_revoke") { sessionValid = false; return Response.json(true); }
    return Response.json({ message: "unknown synthetic RPC" }, { status: 404 });
  });

  Deno.env.set("SUPABASE_URL", `http://127.0.0.1:${(postgrest.addr as Deno.NetAddr).port}`);
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "local-disposable-key-not-a-secret");
  const { handleRequest } = await import("./index.ts");

  const edge = Deno.serve({ port: 0, onListen() {} }, handleRequest);
  const base = `http://127.0.0.1:${(edge.addr as Deno.NetAddr).port}`;

  try {
    const options = await fetch(base, { method: "OPTIONS" });
    assertEquals(options.status, 200);

    const malformed = await fetch(base, { method: "POST", body: "{" });
    assertEquals(malformed.status, 400);

    const noFounderSession = await fetch(base, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "settlement_start", id: "40000000-0000-0000-0000-000000000036", idempotency_key: "50000000-0000-0000-0000-000000000036" }),
    });
    assertEquals(noFounderSession.status, 401);

    const verify = await fetch(base, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "verify", pin: "synthetic-founder-pin" }),
    });
    assertEquals(verify.status, 200);
    const verified = await verify.json();
    assertEquals(verified.ok, true);
    assertEquals(typeof verified.token, "string");
    assertMatch(verified.token, /^[0-9a-f]{64}$/);

    const decision = await fetch(base, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "donation_review",
        token: verified.token,
        id: "10000000-0000-0000-0000-000000000035",
        status: "verified",
      }),
    });
    assertEquals(decision.status, 200);
    const decisionBody = await decision.json();
    assertEquals(decisionBody.ok, true);
    assertEquals(decisionBody.donation.status, "verified");
    assertMatch(decision.headers.get("x-request-id") || "", /^[0-9a-f-]{36}$/);

    const start = await fetch(base, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "settlement_start",
        token: verified.token,
        id: "40000000-0000-0000-0000-000000000036",
        idempotency_key: "50000000-0000-0000-0000-000000000036",
      }),
    });
    assertEquals(start.status, 200);
    assertEquals((await start.json()).settlement.status, "processing");

    const unsafeForm = new FormData();
    unsafeForm.append("action", "settlement_upload");
    unsafeForm.append("token", verified.token);
    unsafeForm.append("settlement_id", "60000000-0000-0000-0000-000000000036");
    unsafeForm.append("evidence", new File(["%PDF-1.7"], "proof.exe", { type: "application/pdf" }));
    const unsafeUpload = await fetch(base, { method: "POST", body: unsafeForm });
    assertEquals(unsafeUpload.status, 415);

    const mimeForm = new FormData();
    mimeForm.append("action", "settlement_upload");
    mimeForm.append("token", verified.token);
    mimeForm.append("settlement_id", "60000000-0000-0000-0000-000000000036");
    mimeForm.append("evidence", new File(["%PDF-1.7"], "wrong-mime.png", { type: "image/png" }));
    const wrongMime = await fetch(base, { method: "POST", body: mimeForm });
    assertEquals(wrongMime.status, 415);

    const largeForm = new FormData();
    largeForm.append("action", "settlement_upload");
    largeForm.append("token", verified.token);
    largeForm.append("settlement_id", "60000000-0000-0000-0000-000000000036");
    largeForm.append("evidence", new File([new Uint8Array(5242881)], "too-large.pdf", { type: "application/pdf" }));
    const oversized = await fetch(base, { method: "POST", body: largeForm });
    assertEquals(oversized.status, 413);

    const uploadForm = new FormData();
    uploadForm.append("action", "settlement_upload");
    uploadForm.append("token", verified.token);
    uploadForm.append("settlement_id", "60000000-0000-0000-0000-000000000036");
    uploadForm.append("evidence", new File(["%PDF-1.7 synthetic bank statement"], "proof.pdf", { type: "application/pdf" }));
    const upload = await fetch(base, { method: "POST", body: uploadForm });
    assertEquals(upload.status, 200);
    assertMatch((await upload.json()).settlement.evidence_sha256, /^[0-9a-f]{64}$/);

    const duplicateForm = new FormData();
    duplicateForm.append("action", "settlement_upload");
    duplicateForm.append("token", verified.token);
    duplicateForm.append("settlement_id", "60000000-0000-0000-0000-000000000036");
    duplicateForm.append("evidence", new File(["%PDF-1.7 synthetic bank statement"], "replacement.pdf", { type: "application/pdf" }));
    const replacement = await fetch(base, { method: "POST", body: duplicateForm });
    assertEquals(replacement.status, 409);

    const settle = await fetch(base, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "settlement_verify",
        token: verified.token,
        settlement_id: "60000000-0000-0000-0000-000000000036",
        payout_reference: "SYNTHETIC-SETTLEMENT-REF",
      }),
    });
    assertEquals(settle.status, 200);
    assertEquals((await settle.json()).settlement.status, "paid");

    delaySettlementStart = true;
    const timedOutStart = await fetch(base, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "settlement_start",
        token: verified.token,
        id: "40000000-0000-0000-0000-000000000036",
        idempotency_key: "50000000-0000-0000-0000-000000000037",
      }),
    });
    assertEquals(timedOutStart.status, 503);
    delaySettlementStart = false;

    const logout = await fetch(base, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "logout", token: verified.token }),
    });
    assertEquals(logout.status, 200);
    assertEquals((await logout.json()).ok, true);

    const revokedEvidence = await fetch(base, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "document_url", token: verified.token, kind: "settlement_evidence", id: "60000000-0000-0000-0000-000000000036" }),
    });
    assertEquals(revokedEvidence.status, 401);

    sessionValid = false;
    const expired = await fetch(base, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "donation_review",
        token: verified.token,
        id: "10000000-0000-0000-0000-000000000035",
        status: "verified",
      }),
    });
    assertEquals(expired.status, 401);
    assertEquals((await expired.json()).error, "Founder session expired. Sign in again.");

    sessionValid = true;
    failSessionCheck = true;
    const unavailable = await fetch(base, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "donation_review",
        token: verified.token,
        id: "10000000-0000-0000-0000-000000000035",
        status: "verified",
      }),
    });
    assertEquals(unavailable.status, 503);
    assertEquals((await unavailable.json()).error, "Founder authorization service is temporarily unavailable.");

    failSessionCheck = false;
    await postgrest.shutdown();
    await postgrest.finished;
    postgrestClosed = true;
    const networkFailure = await fetch(base, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "donation_review",
        token: verified.token,
        id: "10000000-0000-0000-0000-000000000035",
        status: "verified",
      }),
    });
    assertEquals(networkFailure.status, 503);

    assertEquals(calls.filter((x) => x === "vf_founder_gate_verify").length, 1);
    assertEquals(calls.filter((x) => x === "vf_review_donation_atomic").length, 1);
  } finally {
    await edge.shutdown();
    if (!postgrestClosed) await postgrest.shutdown();
    await edge.finished;
    if (!postgrestClosed) await postgrest.finished;
  }
});
