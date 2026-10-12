// Test-only HTTP harness exercises the real Gateway client; production authentication has separate route tests.
import { createServiceServer, readJson, writeServiceJson } from "@atelier/config/http";
import { verifyActor } from "@atelier/config/principal";
import { requestService } from "../../../apps/web-gateway/src/lib/gateway/http-client.ts";
const server = createServiceServer({name:"web-gateway", version:"test", health:()=>({status:"ok"}), internalToken:process.env.ATELIER_INTERNAL_SERVICE_TOKEN, routes: {
  "POST /api/checkout": async ({request,response,correlationId}) => {
    const actor = verifyActor(request.headers["x-actor"]);
    const body = await readJson(request);
    const result = await requestService("commerce", "/v1/commerce/checkout", {method:"POST",body,actor,correlationId,headers:{"idempotency-key":request.headers["idempotency-key"]},timeoutMs:10000});
    writeServiceJson(response,201,result,correlationId);
  },
}});
server.listen(4200,"127.0.0.1");
