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
globalThis.fetch = async url => {
  assert.match(String(url), /\.volces\.com\//);
  return new Response(new Uint8Array([137,80,78,71]),{status:200,headers:{'content-type':'image/png','content-length':'4'}});
};
response = await worker.fetch(new Request('https://backup.example/api/image-proxy',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({url:'https://ark-content.tos-cn-beijing.volces.com/result.png'})}));
assert.equal(response.status, 200);
assert.equal(response.headers.get('content-type'), 'image/png');
assert.equal((await response.arrayBuffer()).byteLength, 4);

globalThis.fetch = async (_url, options) => {
  const payload = JSON.parse(options.body);
  assert.equal(payload.layer_decomposition, true);
  assert.match(payload.prompt, /一件单品输出为一个独立透明图层/);
  return new Response(JSON.stringify({data:[
    {url:'https://example.com/base.png',z_index:0,name:'底图',description:'纯白背景'},
    {url:'https://example.com/cardigan.png',z_index:1,name:'人物穿着的白色针织开衫',description:'人物身上的白色针织开衫'},
    {url:'https://example.com/skirt.png',z_index:2,name:'粉色蛋糕长裙',description:'粉色多层褶皱裙子'},
    {url:'https://example.com/person.png',z_index:3,name:'人物',description:'完整人物'}
  ]}),{status:200,headers:{'content-type':'application/json','x-request-id':'req-layers'}});
};
response = await worker.fetch(new Request('https://backup.example/api/garments/decompose',{method:'POST',headers:{'content-type':'application/json','x-ark-api-key':'test-key','x-ark-model':'doubao-seedream-5-0-pro-260628'},body:JSON.stringify({image:'data:image/png;base64,cGl4ZWw='})}));
assert.equal(response.status, 200);
const decomposition = await response.json();
assert.equal(decomposition.items.length, 2);
assert.equal(decomposition.items[0].image, 'https://example.com/cardigan.png');
assert.equal(decomposition.items[1].image, 'https://example.com/skirt.png');
assert.equal('name' in decomposition.items[0], false);
assert.equal('category' in decomposition.items[0], false);

let qualityPayload;
globalThis.fetch = async (_url, options) => {
  qualityPayload = JSON.parse(options.body);
  assert.equal('layer_decomposition' in qualityPayload, false);
  assert.match(qualityPayload.prompt, /完整的白底电商商品图/);
  assert.match(qualityPayload.prompt, /只处理图片中的外套/);
  return new Response(JSON.stringify({data:[{url:'https://example.com/complete-coat.png'}]}),{status:200,headers:{'content-type':'application/json','x-request-id':'req-quality'}});
};
response = await worker.fetch(new Request('https://backup.example/api/garments/decompose',{method:'POST',headers:{'content-type':'application/json','x-ark-api-key':'test-key','x-ark-model':'doubao-seedream-5-0-pro-260628'},body:JSON.stringify({image:'data:image/png;base64,cGl4ZWw=',mode:'quality',target:'外套'})}));
assert.equal(response.status, 200);
const qualityResult = await response.json();
assert.equal(qualityResult.items.length, 1);
assert.equal(qualityResult.items[0].image, 'https://example.com/complete-coat.png');
assert.equal(qualityResult.mode, 'quality');
assert.equal(qualityResult.target, '外套');

let upstreamPayload;
globalThis.fetch = async (_url, options) => {
  upstreamPayload = JSON.parse(options.body);
  assert.equal(options.headers.authorization, 'Bearer test-key');
  return new Response(JSON.stringify({data:[{url:'https://example.com/result.png'}]}),{status:200,headers:{'content-type':'application/json','x-request-id':'req-test'}});
};
response = await worker.fetch(new Request('https://backup.example/api/try-on',{method:'POST',headers:{'content-type':'application/json','x-ark-api-key':'test-key','x-ark-model':'ep-seedream'},body:JSON.stringify({person:'data:image/png;base64,cGl4ZWw=',references:[{image:'data:image/png;base64,cGl4ZWw=',category:'上衣',note:'白色上衣'}],scope:'upper',profile:{height:165,weight:52,waist:66,fit:'relaxed'},size:'1K'})}));
const tryOnResult = await response.json();
assert.equal(response.status, 200);
assert.equal(tryOnResult.image, 'https://example.com/result.png');
assert.equal(upstreamPayload.model, 'ep-seedream');
assert.equal(upstreamPayload.image.length, 2);
assert.match(upstreamPayload.prompt, /身高约165/);
assert.match(upstreamPayload.prompt, /偏好宽松版型/);

let upstreamAborted = false;
globalThis.fetch = async (_url, options) => new Promise((resolve, reject) => {
  const abort = () => {
    upstreamAborted = true;
    reject(new DOMException('Aborted', 'AbortError'));
  };
  if (options.signal.aborted) abort();
  else options.signal.addEventListener('abort', abort, {once:true});
});
const clientController = new AbortController();
response = await worker.fetch(new Request('https://backup.example/api/garments/decompose',{method:'POST',headers:{'content-type':'application/json','x-ark-api-key':'test-key','x-ark-model':'doubao-seedream-5-0-pro-260628'},body:JSON.stringify({image:'data:image/png;base64,cGl4ZWw='}),signal:clientController.signal}));
const reader = response.body.getReader();
await reader.read();
clientController.abort();
await reader.cancel();
await new Promise(resolve=>setTimeout(resolve,0));
assert.equal(upstreamAborted, true);
globalThis.fetch = originalFetch;
console.log('Worker routes and Ark forwarding verified');
