import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const worker = (await import(pathToFileURL(resolve('dist/server/index.js')))).default;
let response = await worker.fetch(new Request('https://backup.example/'));
assert.equal(response.status, 200);
assert.match(await response.text(), /衣元库/);
response = await worker.fetch(new Request('https://backup.example/api/status'));
assert.equal(response.status, 200);
assert.equal((await response.json()).configured, false);
response = await worker.fetch(new Request('https://backup.example/api/garments/decompose',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({image:'data:image/png;base64,cGl4ZWw='})}));
assert.equal(response.status, 401);

const originalFetch = globalThis.fetch;
let upstreamPayload;
globalThis.fetch = async (_url, options) => {
  upstreamPayload = JSON.parse(options.body);
  assert.equal(options.headers.authorization, 'Bearer test-key');
  return new Response(JSON.stringify({data:[{url:'https://example.com/result.png'}]}),{status:200,headers:{'content-type':'application/json','x-request-id':'req-test'}});
};
response = await worker.fetch(new Request('https://backup.example/api/try-on',{method:'POST',headers:{'content-type':'application/json','x-ark-api-key':'test-key','x-ark-model':'ep-seedream'},body:JSON.stringify({person:'data:image/png;base64,cGl4ZWw=',references:[{image:'data:image/png;base64,cGl4ZWw=',category:'上衣',note:'白色上衣'}],scope:'upper',size:'1K'})}));
globalThis.fetch = originalFetch;
assert.equal(response.status, 200);
assert.equal(upstreamPayload.model, 'ep-seedream');
assert.equal(upstreamPayload.image.length, 2);
console.log('Worker routes and Ark forwarding verified');
