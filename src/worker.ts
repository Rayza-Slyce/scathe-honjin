interface Binding {fetch(request:Request):Promise<Response>}
interface Env {ASSETS:Binding;LEADERSHIP?:Binding}
const privateHeaders={'Cache-Control':'private, no-store, max-age=0','CDN-Cache-Control':'no-store','Cloudflare-CDN-Cache-Control':'no-store',Vary:'Cookie'}
export default {
  async fetch(request:Request,env:Env):Promise<Response>{
    const url=new URL(request.url)
    if(url.pathname.startsWith('/api/leadership/')) {
      // An explicit public facade: never forward internal collector routes or
      // arbitrary provider URLs/headers into the private service binding.
      const allowed=/^\/api\/leadership\/(candidate|session|logout|prewar\/(?:context(?:\/refresh)?|history(?:\/refresh)?|personal\/refresh|latest|compare|snapshots\/[a-f0-9-]{36}(?:\/report)?)|wars(?:\/\d+(?:\/report|\/members\/\d+\/events)?)?)$/.test(url.pathname)
      if(!allowed)return new Response('Not found',{status:404,headers:privateHeaders})
      if(!env.LEADERSHIP)return new Response('Leadership service unavailable',{status:503,headers:privateHeaders})
      const headers=new Headers()
      for(const key of ['Cookie','Origin','Content-Type','CF-Connecting-IP']){const value=request.headers.get(key);if(value)headers.set(key,value)}
      try{
        let body:ArrayBuffer|undefined
        if(!['GET','HEAD'].includes(request.method)&&request.body){
          const reader=request.body.getReader(),chunks:Uint8Array[]=[];let size=0
          for(;;){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>(url.pathname==='/api/leadership/prewar/compare'?524288:256)){await reader.cancel();return new Response('Invalid request',{status:400,headers:privateHeaders})}chunks.push(part.value)}
          const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}body=bytes.buffer
        }
        const init:RequestInit={method:request.method,headers,body,redirect:'manual'}
        const response=await env.LEADERSHIP.fetch(new Request('https://leadership.internal'+url.pathname,init))
        if(response.status>=300&&response.status<400)return new Response('Leadership service unavailable',{status:502,headers:privateHeaders})
        const output=new Headers(response.headers);for(const [key,value] of Object.entries(privateHeaders))output.set(key,value)
        return new Response(response.body,{status:response.status,headers:output})
      }catch{return new Response('Leadership service unavailable',{status:503,headers:privateHeaders})}
    }
    return env.ASSETS.fetch(request)
  },
}
