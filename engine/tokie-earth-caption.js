/* Adapted from the supplied earth.frag. The glyph is clipped in terrain space. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieEarthCaption=api;})(globalThis,()=>{
 "use strict";
 const fragment="precision highp float;\nuniform vec2 res,rot; uniform sampler2D glyph;\nuniform float seed,sea,mount,temp,detail,cloud,t,sun;\nfloat hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031+seed*.000173);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}\nfloat noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}\nfloat fb(vec2 p){float a=.5,v=0.;for(int i=0;i<5;i++){v+=noise(p)*a;p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return v;}\nfloat level(){return .27+sea*.43;}\nfloat land(vec2 p){vec2 q=p*1.25+vec2(fb(p*1.4),fb(p*1.4+25.))*1.6;float continent=fb(q);float ridge=1.-abs(2.*fb(p*4.+18.)-1.);float belt=smoothstep(.45,.78,fb(p*1.8+39.));return continent+max(continent-level(),0.)*(ridge*ridge*belt*mount*1.8)+detail*.035*fb(p*36.);}\nfloat bed(vec2 p){float h=land(p)-level();return h>0.?h*(.24+mount*1.45):h*.35;}\nfloat wave(vec2 p){return .004*sin(p.x*39.+p.y*17.+t*2.)+.003*sin(p.y*61.-p.x*22.-t*1.5)+.0015*sin(p.x*91.+p.y*77.+t*3.);}\nfloat top(vec2 p){return max(bed(p),wave(p));}\nfloat field(vec3 p){vec2 q=abs(p.xz)-vec2(2.2,1.45);vec2 guv=vec2(p.x/4.4+.5,.5-p.z/2.9);float g=(.5-texture2D(glyph,clamp(guv,0.,1.)).r)*.22;return max(max(g,max(q.x,q.y)),max(-.19-p.y,p.y-top(p.xz)));}\nvec3 norm(vec3 p){vec2 e=vec2(.002,0.);return normalize(vec3(field(p+e.xyy)-field(p-e.xyy),field(p+e.yxy)-field(p-e.yxy),field(p+e.yyx)-field(p-e.yyx)));}\nvoid main(){\nvec2 uv=(gl_FragCoord.xy-.5*res)/res.y;\nvec3 ro=vec3(sin(rot.x)*cos(rot.y),sin(rot.y),cos(rot.x)*cos(rot.y))*6.5;\nvec3 f=normalize(-ro),r=normalize(cross(f,vec3(0,1,0))),u=cross(r,f);\nvec3 rd=normalize(f*1.4+uv.x*r+uv.y*u);\nvec3 bg=mix(vec3(.018,.032,.055),vec3(.10,.17,.23),max(0.,1.-length(uv)*1.3));\nfloat d=0.,h=0.;vec3 p;\nfor(int i=0;i<150;i++){p=ro+rd*d;h=field(p);if(h<.0018||d>12.)break;d+=max(h*.36,.002);}\nif(d>12.||h>.008){gl_FragColor=vec4(0.);return;}\nvec3 n=norm(p),l=normalize(vec3(cos(sun*6.283),.85,sin(sun*6.283)));\nfloat dif=max(dot(n,l),0.),shadow=1.,st=.018;\nfor(int i=0;i<18;i++){float sh=field(p+n*.008+l*st);shadow=min(shadow,8.*sh/st);st+=max(.025,sh*.6);if(st>2.5)break;}\nshadow=clamp(shadow,.2,1.);\nfloat b=bed(p.xz),wet=fb(p.xz*3.3+22.),climate=temp-abs(p.z)*.24;\nvec3 col;\nif(n.y<.15||p.y<-.17){col=mix(vec3(.075,.065,.052),vec3(.30,.24,.16),fb(p.xz*30.+p.y*17.));}\nelse if(b<wave(p.xz)+.002){float depth=clamp(-b*9.,0.,1.);col=mix(vec3(.06,.48,.46),vec3(.008,.055,.19),depth);float fr=pow(1.-max(dot(n,-rd),0.),4.);col=mix(col,vec3(.22,.38,.52),fr*.55);float spec=pow(max(dot(reflect(-l,n),-rd),0.),100.);float foam=exp(-abs(b)*160.)*smoothstep(.42,.68,fb(p.xz*75.+t*.3));col+=vec3(.9,.95,1.)*(spec*.9+foam*.6);col*=.7+.3*dif;}\nelse{float snowline=.15+climate*.48;vec3 grass=mix(vec3(.37,.35,.13),vec3(.055,.24,.095),smoothstep(.25,.65,wet));vec3 desert=vec3(.58,.42,.22);col=mix(grass,desert,smoothstep(.48,.9,climate)*(1.-wet));col=mix(col,vec3(.30,.29,.26),smoothstep(.13,.38,b)+smoothstep(.55,.9,1.-n.y)*.3);col=mix(col,vec3(.89,.93,.96),smoothstep(snowline,snowline+.07,b+fb(p.xz*22.)*.035));col=mix(col,vec3(.64,.55,.34),exp(-b*95.)*.7);col*=.82+.32*fb(p.xz*70.);col*=.32+.88*dif*shadow;}\nfloat cs=smoothstep(.53,.76,fb(p.xz*2.5+vec2(t*.04,t*.018)))*cloud;col*=1.-cs*.28;\nif(rd.y<-.03){float ct=(.72-p.y)/(-rd.y);vec2 cp=p.xz-rd.xz*ct;float cl=smoothstep(.53,.78,fb(cp*2.5+vec2(t*.04,t*.018)))*cloud;cl*=smoothstep(0.,.18,2.2-abs(cp.x))*smoothstep(0.,.18,1.45-abs(cp.y));col=mix(col,vec3(.88,.93,.98),cl*.8);}\ngl_FragColor=vec4(pow(max(col,0.),vec3(.85)),1.);\n}\n";
 function create(mask){
  const canvas=document.createElement("canvas"),gl=canvas.getContext("webgl",{alpha:true,preserveDrawingBuffer:true,premultipliedAlpha:false});
  if(!gl)throw Error("地球字幕にはWebGLが必要です。");
  const compile=(kind,source)=>{const s=gl.createShader(kind);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){const e=gl.getShaderInfoLog(s);gl.deleteShader(s);throw Error(e);}return s;};
  const vs=compile(gl.VERTEX_SHADER,"attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}"),fs=compile(gl.FRAGMENT_SHADER,fragment),prog=gl.createProgram();
  gl.attachShader(prog,vs);gl.attachShader(prog,fs);gl.linkProgram(prog);gl.deleteShader(vs);gl.deleteShader(fs);
  if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));
  const buf=gl.createBuffer(),tex=gl.createTexture();gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);
  // Two chamfer distance transforms produce a signed glyph distance texture.
  const n=256,mc=document.createElement("canvas");mc.width=mc.height=n;const ctx=mc.getContext("2d");ctx.drawImage(mask,0,0,n,n);
  const rgba=ctx.getImageData(0,0,n,n),inside=new Uint8Array(n*n);
  for(let i=0;i<inside.length;i++)inside[i]=rgba.data[i*4+3]>100?1:0;
  function distance(value){
   const d=new Float32Array(n*n);for(let i=0;i<d.length;i++)d[i]=inside[i]===value?0:1e4;
   for(let y=0;y<n;y++)for(let x=0;x<n;x++){const i=y*n+x;if(x)d[i]=Math.min(d[i],d[i-1]+1);if(y){d[i]=Math.min(d[i],d[i-n]+1);if(x)d[i]=Math.min(d[i],d[i-n-1]+1.414);if(x<n-1)d[i]=Math.min(d[i],d[i-n+1]+1.414);}}
   for(let y=n-1;y>=0;y--)for(let x=n-1;x>=0;x--){const i=y*n+x;if(x<n-1)d[i]=Math.min(d[i],d[i+1]+1);if(y<n-1){d[i]=Math.min(d[i],d[i+n]+1);if(x)d[i]=Math.min(d[i],d[i+n-1]+1.414);if(x<n-1)d[i]=Math.min(d[i],d[i+n+1]+1.414);}}return d;
  }
  const a=distance(1),b=distance(0);
  for(let i=0;i<a.length;i++){const v=Math.max(0,Math.min(255,128+(b[i]-a[i])*5));rgba.data.set([v,v,v,255],i*4);}
  ctx.putImageData(rgba,0,0);gl.bindTexture(gl.TEXTURE_2D,tex);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,mc);
  for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);
  mc.width=mc.height=1;
  function render(t,p={}){
   const w=Math.min(768,Math.max(64,mask.width)),h=Math.min(768,Math.max(64,mask.height));
   if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
   gl.viewport(0,0,w,h);gl.useProgram(prog);gl.bindBuffer(gl.ARRAY_BUFFER,buf);
   const loc=gl.getAttribLocation(prog,"p");gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,2,gl.FLOAT,false,0,0);
   const u=(k,v)=>gl.uniform1f(gl.getUniformLocation(prog,k),v);
   gl.uniform2f(gl.getUniformLocation(prog,"res"),w,h);gl.uniform2f(gl.getUniformLocation(prog,"rot"),(p.captionEarthYaw??0)*Math.PI/180,(p.captionEarthPitch??70)*Math.PI/180);
   u("seed",p.captionEarthSeed??42);u("sea",(p.captionEarthSea??48)/100);u("mount",(p.captionEarthMount??65)/100);
   u("temp",(p.captionEarthTemp??50)/100);u("detail",(p.captionEarthDetail??65)/100);u("cloud",(p.captionEarthCloud??25)/100);u("sun",(p.captionEarthSun??55)/100);u("t",t*(p.captionEarthSpeed??1));
   gl.drawArrays(gl.TRIANGLES,0,6);return canvas;
  }
  return {render,dispose(){gl.deleteTexture(tex);gl.deleteBuffer(buf);gl.deleteProgram(prog);gl.getExtension("WEBGL_lose_context")?.loseContext();canvas.width=canvas.height=1;}};
 }
 return Object.freeze({create});
});
