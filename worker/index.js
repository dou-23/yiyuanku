const ASSETS = __EMBEDDED_ASSETS__;
const ARK_URL = "https://ark.cn-beijing.volces.com/api/v3/images/generations";
const DEFAULT_MODEL = "doubao-seedream-5-0-pro-260628";
const MAX_REFERENCES = 9;
const CATEGORIES = new Set(["整套穿搭","帽子","上衣","外套","裤子","裙子","连体服装","鞋子","围巾","包包","腰带","其他配饰"]);
const DECOMPOSE_TARGETS = new Set(["all","帽子","上衣","外套","裤子","裙子","连体服装","鞋子","围巾","包包"]);
const MIME = {"/":"text/html; charset=utf-8","/index.html":"text/html; charset=utf-8","/styles.css":"text/css; charset=utf-8","/app.js":"text/javascript; charset=utf-8","/cloud-config.js":"text/javascript; charset=utf-8","/cloud.js":"text/javascript; charset=utf-8","/vendor/supabase.min.js":"text/javascript; charset=utf-8","/assets/mark.svg":"image/svg+xml","/assets/model.svg":"image/svg+xml","/assets/landing-overview.png":"image/png","/assets/landing-tryon.png":"image/png","/assets/landing-decompose.png":"image/png","/assets/landing-closet.png":"image/png"};

class ApiError extends Error { constructor(message,status=400,requestId=null){super(message);this.status=status;this.requestId=requestId;} }
const security={"cache-control":"no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer","x-frame-options":"SAMEORIGIN","permissions-policy":"camera=(self), microphone=()","content-security-policy":"default-src 'self'; img-src 'self' data: blob: https:; media-src 'self' blob:; connect-src 'self' https://*.supabase.co; script-src 'self'; style-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'"};
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{...security,"content-type":"application/json; charset=utf-8"}});

function streamedJson(task,clientSignal){
  const encoder=new TextEncoder(),heartbeat=encoder.encode(`${" ".repeat(2048)}\n`);
  const upstream=new AbortController();
  let timer,closed=false;
  const abort=()=>upstream.abort();
  if(clientSignal){if(clientSignal.aborted)abort();else clientSignal.addEventListener("abort",abort,{once:true});}
  const finish=(controller,value)=>{if(closed)return;closed=true;clearInterval(timer);controller.enqueue(encoder.encode(JSON.stringify(value)));controller.close();};
  const stream=new ReadableStream({
    start(controller){
      controller.enqueue(heartbeat);
      timer=setInterval(()=>{if(!closed)controller.enqueue(heartbeat)},8000);
      Promise.resolve().then(()=>task(upstream.signal)).then(async response=>{let value;try{value=await response.json()}catch{value={error:"在线服务没有返回有效结果。"}}finish(controller,value)}).catch(error=>finish(controller,error instanceof ApiError?{error:error.message,request_id:error.requestId}:{error:"在线服务暂时发生内部错误。"}));
    },
    cancel(){closed=true;clearInterval(timer);abort();}
  });
  return new Response(stream,{headers:{...security,"content-type":"application/json; charset=utf-8","x-content-type-options":"nosniff"}});
}

function decodeAsset(path){const encoded=ASSETS[path==="/"?"/index.html":path];if(!encoded)return null;const binary=atob(encoded),bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);return bytes;}
function credentials(request){const key=(request.headers.get("x-ark-api-key")||"").trim(),model=(request.headers.get("x-ark-model")||DEFAULT_MODEL).trim();if(!key||key.length>4096)throw new ApiError("请输入有效的火山方舟 API Key。",401);if(!/^[A-Za-z0-9_.:-]{3,180}$/.test(model))throw new ApiError("Seedream 模型或接入点 ID 格式不正确。");return{key,model};}
function validateImage(value){if(typeof value!=="string"||value.length>32*1024*1024)throw new ApiError("图片数据无效或超过限制。");if(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value))return value;try{const url=new URL(value);if(url.protocol==="https:"&&!url.username&&!url.password)return value;}catch{}throw new ApiError("仅支持 JPG、PNG、WebP 或 HTTPS 图片地址。");}
function arkImageUrl(value){let url;try{url=new URL(value)}catch{throw new ApiError("网络图片地址无效。");}const host=url.hostname.toLowerCase();if(url.protocol!=="https:"||url.username||url.password||!(host.endsWith(".volces.com")||host.endsWith(".volccdn.com")))throw new ApiError("只允许读取火山方舟生成的图片地址。");return url.toString();}
async function proxyImage(request){const input=await request.json(),url=arkImageUrl(input.url);let response;try{response=await fetch(url,{redirect:"follow",signal:request.signal});}catch{throw new ApiError("无法读取火山方舟生成的图片，请重新生成或稍后重试。",502);}if(!response.ok)throw new ApiError(`网络图片读取失败：HTTP ${response.status}`,502);const finalHost=new URL(response.url||url).hostname.toLowerCase();if(!(finalHost.endsWith(".volces.com")||finalHost.endsWith(".volccdn.com")))throw new ApiError("图片跳转到了不受信任的地址。",403);const type=(response.headers.get("content-type")||"").split(";")[0].toLowerCase();if(!["image/jpeg","image/png","image/webp"].includes(type))throw new ApiError("网络地址没有返回支持的图片格式。",415);const declared=Number(response.headers.get("content-length")||0);if(declared>20*1024*1024)throw new ApiError("网络图片超过 20 MB，无法裁剪。",413);const bytes=await response.arrayBuffer();if(bytes.byteLength>20*1024*1024)throw new ApiError("网络图片超过 20 MB，无法裁剪。",413);return new Response(bytes,{headers:{...security,"content-type":type,"content-length":String(bytes.byteLength)}});}
function category(text){const value=String(text||"").toLowerCase(),rules=[["外套",["外套","大衣","夹克","西装","风衣","coat","jacket","blazer"]],["连体服装",["连衣裙","连体","dress","jumpsuit"]],["裤子",["裤","trouser","pants","jeans","shorts"]],["裙子",["裙","skirt"]],["上衣",["上衣","衬衫","针织","卫衣","t恤","内搭","shirt","top","sweater","hoodie"]],["帽子",["帽","hat","cap","beret"]],["鞋子",["鞋","靴","shoe","sneaker","boot"]],["围巾",["围巾","披肩","scarf","shawl"]],["包包",["包","bag","handbag","purse"]],["腰带",["腰带","皮带","belt"]]];for(const [name,words] of rules)if(words.some(word=>value.includes(word)))return name;return"其他配饰";}
const GARMENT_TERMS=["服装","服饰","衣服","上衣","内搭","t恤","衬衫","针织","开衫","毛衣","卫衣","背心","吊带","外套","大衣","夹克","西装","风衣","羽绒服","裤","牛仔裤","短裤","裙","连衣裙","连体裤","帽","鞋","靴","围巾","披肩","包","腰带","皮带","手套","袜","领带","领结","眼镜","发带","配饰","garment","clothing","shirt","top","sweater","cardigan","hoodie","coat","jacket","blazer","pants","trouser","jeans","shorts","skirt","dress","jumpsuit","hat","cap","shoe","sneaker","boot","scarf","shawl","bag","purse","belt","glove","sock","tie"];
const NON_GARMENT_NAMES=new Set(["底图","背景","纯白背景","白色背景","人物","模特","人像","人体","皮肤","头发","脸","面部","手臂","手","腿","文字","标题","background","base","base image","person","model","portrait","body","skin","hair","face","arm","hand","leg","text","title"]);
function isGarmentLayer(layer){
  if(Number(layer?.z_index)===0)return false;
  const name=String(layer?.name||"").trim().toLowerCase(),description=String(layer?.description||"").trim().toLowerCase();
  if(NON_GARMENT_NAMES.has(name))return false;
  const text=`${name} ${description}`;
  if(GARMENT_TERMS.some(term=>text.includes(term)))return true;
  return !["背景","人物","模特","人像","人体","皮肤","头发","脸部","面部","手臂","手部","腿部","文字","标题","background","person","model","portrait","body","skin","hair","face","arm","hand","leg","text","title"].some(term=>name.includes(term));
}
function garmentName(layer,itemCategory){
  const raw=String(layer?.name||layer?.description||itemCategory||"服装单品")
    .replace(/人物|模特|穿着|所穿|身上|佩戴|所戴|图层|独立|商品图/gi,"")
    .replace(/^[\s：:，,、的]+|[\s：:，,、的]+$/g,"")
    .replace(/\s{2,}/g," ");
  return (raw||itemCategory||"服装单品").slice(0,80);
}
function layers(body){const output=[];for(const item of Array.isArray(body.data)?body.data:[]){if(!item||typeof item!=="object")continue;const nested=item.layers||item.layer_images;if(Array.isArray(nested))output.push(...nested.filter(x=>x&&typeof x==="object"));else output.push(item);}return output;}
function firstImage(body){const item=Array.isArray(body.data)?body.data[0]:null;if(item?.url)return item.url;if(item?.b64_json)return`data:image/png;base64,${item.b64_json}`;throw new ApiError("模型没有返回可用图片。",502);}
async function callArk(payload,key,signal){let response,timedOut=false;const controller=new AbortController(),timeout=setTimeout(()=>{timedOut=true;controller.abort()},300000),cancel=()=>controller.abort();if(signal){if(signal.aborted)cancel();else signal.addEventListener("abort",cancel,{once:true});}try{response=await fetch(ARK_URL,{method:"POST",headers:{"authorization":`Bearer ${key}`,"content-type":"application/json"},body:JSON.stringify(payload),signal:controller.signal});}catch(error){if(controller.signal.aborted&&!timedOut)throw new ApiError("本次生成已取消。已提交到模型的请求可能无法立即停止，请先核对方舟调用记录。",499);throw new ApiError(timedOut?"火山方舟处理超过 300 秒，已停止等待；请勿立即重复提交。":"无法连接火山方舟，请稍后重试。",502);}finally{clearTimeout(timeout);signal?.removeEventListener?.("abort",cancel);}let body={};try{body=await response.json();}catch{throw new ApiError("火山方舟没有返回有效数据。",502);}const requestId=response.headers.get("x-request-id")||body.request_id||null;if(!response.ok||body.error){const detail=body.error||{},code=detail.code||body.code||response.status,message=detail.message||body.message||"调用失败";throw new ApiError(`火山方舟调用失败（${code}）：${message}`,response.status>=400?response.status:502,requestId);}return{body,requestId};}
async function decompose(request,key,model,signal){
  const input=await request.json(),image=validateImage(input.image),mode=input.mode==="quality"?"quality":"fast",target=DECOMPOSE_TARGETS.has(input.target)?input.target:"all";
  if(mode==="quality"){
    if(target==="all")throw new ApiError("高质量单品图需要指定一种目标服装。",400);
    const prompt=`只处理图片中的${target}。识别它的真实颜色、面料、图案、纽扣、口袋、领口、袖子、衣摆和版型，生成一张完整的白底电商商品图。必须是单独一件${target}，正面居中，完整展示全部可见结构；人物、脸、头发、皮肤、手脚、内搭、其他衣服、包和背景全部去除。允许补齐被人体轻微遮挡但结构明确的连接部分，使衣身、两侧袖子和边缘连续完整；不要改变原款式，不要添加图片中不存在的装饰、文字或配件。纯白背景，不要人物，不要模特，不要衣架，不要阴影场景。`;
    const {body,requestId}=await callArk({model,prompt,image,size:"1K",output_format:"png",response_format:"url",watermark:false},key,signal);
    return json({items:[{id:crypto.randomUUID(),image:firstImage(body),source_type:"quality_product_image"}],mode,target,request_id:requestId,model,usage:body.usage||null});
  }
  const targetRule=target==="all"?"提取图中清晰可见的主要服装或可穿戴配饰":"只提取图中的"+target+"，其他服装和配饰全部不要输出";
  const prompt=`快速图层抠取：${targetRule}。一件完整单品必须输出为一个独立透明图层；同一件衣服的衣身、左右袖子、领口、口袋和衣摆必须保留在同一个图层中，不得拆成袖口、领口、衣袖等碎片。只保留服装本身，不输出人物、脸、头发、皮肤、四肢、背景或文字。保持原颜色、花纹、面料和版型；遮挡部分不重新设计，模糊或无法确认的物品直接跳过。一件单品输出为一个独立透明图层。`;
  const {body,requestId}=await callArk({model,prompt,image,layer_decomposition:true,size:"1K",output_format:"png",response_format:"url",watermark:false},key,signal),items=[],returnedLayers=layers(body),garmentLayers=returnedLayers.filter(isGarmentLayer),namedMatches=target==="all"?garmentLayers:garmentLayers.filter(layer=>category(`${layer.name||""} ${layer.description||""}`)===target),selectedLayers=target==="all"?garmentLayers:(namedMatches.length?namedMatches:garmentLayers.slice(0,1));
  for(const layer of selectedLayers.slice(0,target==="all"?12:1)){
    const layerImage=layer.url||(layer.b64_json?`data:image/png;base64,${layer.b64_json}`:null);
    if(layerImage)items.push({id:crypto.randomUUID(),image:layerImage,source_type:"fast_layer_cutout"});
  }
  if(!items.length){
    const detail=returnedLayers.length?`模型返回了 ${returnedLayers.length} 个图层，但没有找到${target==="all"?"可独立使用的服装单品":target}。`:`模型没有返回任何图层。`;
    throw new ApiError(`${detail}请先裁去无关背景，或改用高质量单品图。`,422,requestId);
  }
  return json({items,mode,target,request_id:requestId,model,usage:body.usage||null});
}
async function tryOn(request,key,model,signal){const input=await request.json(),person=validateImage(input.person),refs=input.references;if(!Array.isArray(refs)||refs.length<1||refs.length>MAX_REFERENCES)throw new ApiError(`请选择 1–${MAX_REFERENCES} 件服装单品。`);const images=[person],mapping=[];refs.forEach((item,index)=>{if(!item||!CATEGORIES.has(item.category))throw new ApiError("单品分类无效。");images.push(validateImage(item.image));mapping.push(`图${index+2}：${item.category}，目标服装=${String(item.note||item.category).slice(0,120)}`);});const scope=input.scope==="upper"?"仅保留原上半身构图，不补画腿部。":"保持完整人物构图。",extra=String(input.prompt||"").slice(0,500),rawProfile=input.profile&&typeof input.profile==="object"?input.profile:{},profileParts=[],number=(key,min,max,label)=>{const value=Number(rawProfile[key]);if(Number.isFinite(value)&&value>=min&&value<=max)profileParts.push(`${label}${value}`)};number("height",100,230,"身高约");number("weight",30,250,"体重约");number("chest",50,180,"胸围约");number("waist",45,180,"腰围约");number("hips",50,200,"臀围约");const fits={fitted:"偏好合身版型",relaxed:"偏好宽松版型",oversized:"偏好廓形或 Oversize 版型"};if(fits[rawProfile.fit])profileParts.push(fits[rawProfile.fit]);const profileNote=profileParts.length?`\n穿衣比例辅助资料：${profileParts.join("，")}。这些数据只用于调整衣物覆盖比例、长度和松紧感；不得改变图1人物原本的脸、身份、姿势和身体特征，也不要生成尺码文字。`:"",prompt="生成一张真实自然的虚拟换装照片。图1是唯一目标人物，严格保持图1的脸、五官、肤色、发型、体型、姿势、手部、镜头、光线和背景。后续图片只提供服装，不得采用参考图中的人物或背景。必须把每件参考服装穿到图1同一个人身上，不得只选择其中一件；上衣作用于躯干，下装作用于腰部以下，外套位于上衣外层。分类为‘整套穿搭’时，要把该参考图中可见的整套服装作为一个完整造型复现到图1人物身上。保持未指定区域不变，生成自然的面料、褶皱、层叠和遮挡。"+scope+"\n"+mapping.join("\n")+profileNote+(extra?`\n补充要求：${extra}`:"");const size=["1K","1.5K","2K"].includes(input.size)?input.size:"1K",{body,requestId}=await callArk({model,prompt,image:images,size,output_format:"png",response_format:"url",watermark:false},key,signal);return json({id:crypto.randomUUID(),image:firstImage(body),request_id:requestId,model});}

export default {async fetch(request){try{const url=new URL(request.url),path=url.pathname;if(request.method==="GET"&&path==="/api/status")return json({configured:false,provider:"volcengine-ark",region:"cn-beijing",api_base_url:"https://ark.cn-beijing.volces.com/api/v3",seedream_model:DEFAULT_MODEL,max_references:MAX_REFERENCES,storage:"browser-local"});if(path.startsWith("/api/")){if(request.method!=="POST")throw new ApiError("不支持的请求方式。",405);const length=Number(request.headers.get("content-length")||0);if(length>48*1024*1024)throw new ApiError("请求图片总量超过 48 MB。",413);if(path==="/api/image-proxy")return proxyImage(request);const {key,model}=credentials(request);if(path==="/api/garments/decompose")return streamedJson(signal=>decompose(request,key,model,signal),request.signal);if(path==="/api/try-on")return streamedJson(signal=>tryOn(request,key,model,signal),request.signal);throw new ApiError("接口不存在。",404);}if(request.method!=="GET"&&request.method!=="HEAD")return new Response("Method not allowed",{status:405,headers:security});const asset=decodeAsset(path);if(!asset)return new Response("Not found",{status:404,headers:security});return new Response(request.method==="HEAD"?null:asset,{headers:{...security,"content-type":MIME[path]||"application/octet-stream"}});}catch(error){if(error instanceof ApiError)return json({error:error.message,request_id:error.requestId},error.status);return json({error:"在线服务暂时发生内部错误。"},500);}},};
