import { assertEquals, assertMatch } from "jsr:@std/assert@1";

Deno.test("Deno Edge handler serves real HTTP and gates atomic financial RPCs", async () => {
  let failSessionCheck = false;
  let sessionValid = true;
  let postgrestClosed = false;
  const calls: string[] = [];
  const postgrest = Deno.serve({ port: 0, onListen() {} }, async (req) => {
    const url = new URL(req.url);
    const rpc = url.pathname.split("/").pop() || "";
    calls.push(rpc);
    if (failSessionCheck && rpc === "vf_founder_gate_session_valid") {
      return Response.json({ message: "synthetic unavailable" }, { status: 503 });
    }
    if (rpc === "vf_founder_gate_verify") return Response.json(true);
    if (rpc === "vf_founder_gate_session_valid") return Response.json(sessionValid);
    if (rpc === "vf_review_donation_atomic") {
      return Response.json({ id: "10000000-0000-0000-0000-000000000035", status: "verified" });
    }
    if (rpc === "vf_founder_gate_revoke") return Response.json(true);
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
