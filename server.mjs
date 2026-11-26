import http from 'node:http';
import worker from './dist/server/index.js';

const port = Number(process.env.FIT_PORT || 4180);
const maxBody = 50 * 1024 * 1024;

const server = http.createServer(async (incoming, outgoing) => {
  try {
    const chunks = [];
    let total = 0;
    for await (const chunk of incoming) {
      total += chunk.length;
      if (total > maxBody) throw Object.assign(new Error('请求内容过大。'), { status: 413 });
      chunks.push(chunk);
    }
    const headers = new Headers();
    for (const [name, value] of Object.entries(incoming.headers)) {
      if (Array.isArray(value)) value.forEach(item => headers.append(name, item));
      else if (value !== undefined) headers.set(name, value);
    }
    const method = incoming.method || 'GET';
    const init = { method, headers };
    if (method !== 'GET' && method !== 'HEAD') {
      init.body = Buffer.concat(chunks);
      init.duplex = 'half';
    }
    const request = new Request(`http://127.0.0.1:${port}${incoming.url || '/'}`, init);
    const response = await worker.fetch(request);
    outgoing.statusCode = response.status;
    response.headers.forEach((value, name) => outgoing.setHeader(name, value));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    outgoing.statusCode = Number(error?.status) || 500;
    outgoing.setHeader('content-type', 'application/json; charset=utf-8');
    outgoing.end(JSON.stringify({ error: error?.message || '本机服务暂时发生错误。' }));
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`AI Fit Ark ready: http://127.0.0.1:${port}`);
  console.log('Paste the Ark API Key in the page. The key stays in page memory only.');
});
