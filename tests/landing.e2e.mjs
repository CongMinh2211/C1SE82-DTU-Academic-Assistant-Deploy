// Kiểm thử trình duyệt với tài khoản/CSDL tạm; không gửi câu hỏi tới nhà cung cấp AI.
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {createServer} from 'node:net';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root=process.cwd(),temporary=await mkdtemp(path.join(tmpdir(),'dtu-landing-'));
const evidence=path.resolve(process.env.LANDING_EVIDENCE_DIR||'test-results/landing');await mkdir(evidence,{recursive:true});
const port=()=>new Promise(resolve=>{const s=createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});});
const fePort=await port(),bePort=await port(),origin=`http://127.0.0.1:${fePort}`,backend=`http://127.0.0.1:${bePort}`;
const password=randomBytes(20).toString('hex');
const env={...process.env,APP_DATA_DIR:temporary,BETTER_AUTH_SECRET:randomBytes(40).toString('hex'),BETTER_AUTH_URL:origin,
 DATABASE_URL:'',DATABASE_URL_UNPOOLED:'',SOURCE_STORAGE:'local',INDEXING_MODE:'local',EMAIL_OTP_ENABLED:'false',RESEND_API_KEY:'',EMAIL_FROM:'',SMTP_HOST:'',SMTP_USER:'',SMTP_PASSWORD:'',SAVEGATE_API_KEY:'',OPENAI_API_KEY:'',GEMINI_API_KEY:'',XKIRO_API_KEY:'',
 GOOGLE_CLIENT_ID:'landing-test.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'test-only',IN_PROCESS_INDEX_WORKER:'false',API_HOST:'127.0.0.1',API_PORT:String(bePort),BACKEND_INTERNAL_URL:backend,NEXT_TELEMETRY_DISABLED:'1',VERCEL:''};
const seed=`const {getAuth}=await import('./BE/auth.ts');const {getMigrations}=await import('better-auth/db/migration');const a=getAuth();await(await getMigrations(a.options)).runMigrations();for(const email of ['student@example.test','admin@example.test'])await a.api.signUpEmail({body:{email,name:'Landing test',password:process.env.LANDING_TEST_PASSWORD}});const {db}=await import('./BE/db.ts');await db().prepare("UPDATE user SET role='admin' WHERE email=?").run('admin@example.test');process.exit(0);`;
const init=spawnSync(process.execPath,['--import','tsx','--input-type=module','-e',seed],{cwd:root,env:{...env,LANDING_TEST_PASSWORD:password},encoding:'utf8'});
if(init.status!==0)throw new Error(init.stderr);
const children=[];let browser;const results=[];const errors=[];
function start(args){const p=spawn(process.execPath,args,{cwd:root,env,stdio:['ignore','pipe','pipe']});children.push(p);p.stdout.on('data',d=>writeFile(path.join(evidence,'servers.log'),d,{flag:'a'}));p.stderr.on('data',d=>writeFile(path.join(evidence,'servers.log'),d,{flag:'a'}));return p;}
async function wait(url){for(let i=0;i<180;i++){try{if((await fetch(url)).ok)return;}catch{}await new Promise(r=>setTimeout(r,500));}throw new Error('Server not ready: '+url);}
async function check(name,fn){if(process.env.LANDING_CASE && !name.includes(process.env.LANDING_CASE))return;try{await fn();results.push({name,status:'PASS'});console.log('PASS '+name);}catch(e){results.push({name,status:'FAIL',error:e.message});console.error('FAIL '+name+': '+e.message);throw e;}}
async function login(page,email='student@example.test'){await page.locator('input[name=email]').fill(email);await page.locator('input[name=password]').fill(password);await page.locator('button[type=submit]').click();}
async function mockChat(context,fail=false){
 const requests=[];const id=randomUUID(),now=new Date().toISOString();let question='';
 const conversation=()=>({id,title:'Landing test',created_at:now,updated_at:now,messages:[{id:randomUUID(),role:'user',content:question,status:'answered',citations:[],created_at:now},{id:randomUUID(),role:'assistant',content:'Câu trả lời kiểm thử có nguồn. [1]',status:'answered',created_at:now,citations:[{id:'1',documentId:'test-doc',revisionId:'test-rev',chunkId:'test-chunk',title:'Nguồn kiểm thử',version:1,page:1,pageEnd:1,section:'',quote:'Nguồn giả lập',scope:'Chỉ kiểm thử',url:'https://duytan.edu.vn/'}]}]});
 await context.route('**/api/app/chat',async route=>{const req=route.request();assert.ok(req.headers().cookie?.includes('session_token'));const body=req.postDataJSON();requests.push(body);question=body.question;await route.fulfill({status:fail?503:200,contentType:'application/json',body:JSON.stringify(fail?{error:'Dịch vụ kiểm thử tạm thời không khả dụng.'}:conversation())});});
 await context.route(`**/api/app/conversations/${id}`,route=>route.fulfill({contentType:'application/json',body:JSON.stringify(conversation())}));
 return requests;
}
try{
 start(['--import','tsx','BE/server.ts']);await wait(backend+'/api/public/auth-config');
 start(['node_modules/next/dist/bin/next','start','FE','--hostname','127.0.0.1','--port',String(fePort)]);await wait(origin);
 browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',headless:true});
 await check('Public landing desktop tablet mobile; no private data/API',async()=>{
  const context=await browser.newContext();const page=await context.newPage();let privateCalls=0;
  page.on('request',req=>{if(req.url().includes('/api/app/'))privateCalls++;});page.on('pageerror',e=>errors.push(e.message));
  for(const [label,width,height] of [['desktop',1440,1000],['tablet',820,1180],['mobile',390,844],['mobile-small',320,780]]){
   await page.setViewportSize({width,height});await page.goto(origin);await page.locator('#home-question').waitFor();
   assert.equal(new URL(page.url()).pathname,'/');assert.equal(await page.locator('.sidebar').count(),0);
   assert.equal(await page.locator('.side-profile').count(),0);assert.ok(await page.getByRole('navigation',{name:'Điều hướng chính'}).isVisible());
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await page.screenshot({path:path.join(evidence,`landing-${label}.png`),fullPage:true});
  }
  assert.equal(privateCalls,0);assert.equal(errors.length,0);await context.close();
 });
 await check('Storage blocked shows recovery message without sending or redirecting',async()=>{
  const context=await browser.newContext();await context.addInitScript(()=>{Object.defineProperty(window,'sessionStorage',{get(){throw new DOMException('Blocked','SecurityError');}});});
  const page=await context.newPage();await page.goto(origin);await page.locator('#home-question').fill('Học phí');await page.locator('.question-composer button[type=submit]').click();await page.locator('.form-error[role=alert]').waitFor();assert.equal(new URL(page.url()).pathname,'/');assert.equal(await page.locator('#home-question').inputValue(),'Học phí');await context.close();
 });
 await check('Topic selection keeps its question across auth page reload',async()=>{
  const context=await browser.newContext();const page=await context.newPage();await page.goto(origin);await page.locator('.topic-card').first().click();await page.waitForURL('**/dang-nhap');await page.reload();
  const pending=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('dtu-pending-question-v1')));assert.equal(pending.question,'Đăng ký học phần tại DTU như thế nào?');assert.ok(!page.url().includes('học'));await context.close();
 });
 await check('Unauthenticated private routes and chat API remain protected',async()=>{
  const context=await browser.newContext();const page=await context.newPage();
  for(const route of ['/sinh-vien/hoi-dap','/quan-tri/tai-lieu','/tiep-tuc']){await page.goto(origin+route);assert.equal(new URL(page.url()).pathname,'/dang-nhap');}
  const res=await context.request.post(origin+'/api/app/chat',{headers:{Origin:origin},data:{question:'test',requestId:randomUUID()}});assert.equal(res.status(),401);await context.close();
 });
 await check('Draft survives login/register navigation and email login sends once',async()=>{
  const context=await browser.newContext();const page=await context.newPage();const requests=await mockChat(context);const question='Tôi tên Minh, số sinh viên 123456, học phí bao nhiêu?';
  await page.goto(origin);await page.locator('#home-question').fill(question);await page.locator('.question-composer button[type=submit]').click();await page.waitForURL('**/dang-nhap');
  assert.equal(requests.length,0);assert.ok(!page.url().includes('123456'));
  await page.getByRole('link',{name:'Chưa có tài khoản? Đăng ký'}).click();await page.waitForURL('**/dang-ky');
  await page.getByRole('link',{name:'Đã có tài khoản? Đăng nhập'}).click();await page.waitForURL('**/dang-nhap');
  await page.locator('input[name=email]').fill('student@example.test');await page.locator('input[name=password]').fill('wrong-password');await page.locator('button[type=submit]').click();await page.locator('.form-error[role=alert]').waitFor();assert.equal(requests.length,0);
  await login(page);await page.waitForURL('**/sinh-vien/hoi-dap?c=*');await page.getByText('Câu trả lời kiểm thử có nguồn.',{exact:false}).first().waitFor();
  assert.equal(requests.length,1);assert.equal(requests[0].question,question);assert.ok(!page.url().includes('123456'));
  await page.reload();await page.locator('textarea').waitFor();assert.equal(requests.length,1);await context.close();
 });
 await check('New registration retains suggested question and sends once',async()=>{
  const context=await browser.newContext();const page=await context.newPage();const requests=await mockChat(context);
  await page.goto(origin);await page.locator('.hero-suggestions button').first().click();await page.waitForURL('**/dang-nhap');
  await page.getByRole('link',{name:'Chưa có tài khoản? Đăng ký'}).click();await page.locator('input[name=name]').fill('Sinh viên QA');await page.locator('input[name=email]').fill('new@example.test');await page.locator('input[name=password]').fill(password);await page.locator('button[type=submit]').click();
  await page.waitForURL('**/sinh-vien/hoi-dap?c=*');assert.equal(requests.length,1);await context.close();
 });
 await check('Google callback simulation preserves draft; real OAuth request has no question',async()=>{
  const context=await browser.newContext();const page=await context.newPage();const requests=await mockChat(context);let callback;
  page.on('request',req=>{if(req.url().endsWith('/api/auth/sign-in/social')) callback=req.postDataJSON();});
  await context.route('https://accounts.google.com/**',async route=>{
   const res=await context.request.post(origin+'/api/auth/sign-in/email',{headers:{Origin:origin},data:{email:'student@example.test',password}});assert.ok(res.ok());
   await route.fulfill({status:302,headers:{Location:origin+'/tiep-tuc'},body:''});
  });
  await page.goto(origin);await page.locator('#home-question').fill('Điều kiện tốt nghiệp');await page.locator('.question-composer button[type=submit]').click();await page.waitForURL('**/dang-nhap');await page.getByRole('button',{name:'Đăng nhập với Google'}).click();
  await page.waitForURL('**/sinh-vien/hoi-dap?c=*');assert.equal(requests.length,1);assert.equal(callback.callbackURL,'/tiep-tuc');assert.ok(!JSON.stringify(callback).includes('Điều kiện'));
  await context.close();
 });
 await check('Google failure retains pending question and forged callback does not authenticate',async()=>{
  const context=await browser.newContext();const page=await context.newPage();await page.goto(origin);await page.locator('.hero-suggestions button').first().click();await page.waitForURL('**/dang-nhap');
  const before=await page.evaluate(()=>sessionStorage.getItem('dtu-pending-question-v1'));await page.goto(origin+'/dang-nhap?error=access_denied');assert.equal(await page.evaluate(()=>sessionStorage.getItem('dtu-pending-question-v1')),before);
  await context.request.get(origin+'/api/auth/callback/google?code=forged&state=invalid');const session=await context.request.get(origin+'/api/auth/get-session');assert.equal(await session.json(),null);await context.close();
 });
 await check('Root redirect and Student/Admin authorization remain intact',async()=>{
  for(const email of ['student@example.test','admin@example.test']){
   const context=await browser.newContext();const page=await context.newPage();await page.goto(origin+'/dang-nhap');await login(page,email);await page.waitForURL(email.startsWith('admin')?'**/quan-tri':'**/sinh-vien');
   await page.goto(origin);await page.waitForURL('**/sinh-vien/hoi-dap');
   await page.goto(origin+'/quan-tri/tai-lieu');assert.equal(new URL(page.url()).pathname,email.startsWith('admin')?'/quan-tri/tai-lieu':'/sinh-vien');await context.close();
  }
 });
 await check('Chat composer glow loops when idle and respects reduced motion',async()=>{
  const context=await browser.newContext({reducedMotion:"no-preference"});
  const page=await context.newPage();
  await page.goto(origin+'/dang-nhap');
  await login(page);
  await page.waitForURL('**/sinh-vien');
  await page.goto(origin+'/sinh-vien/hoi-dap');
  const composer=page.locator('.chat-composer');
  await composer.waitFor();
  assert.equal(await composer.evaluate(el=>getComputedStyle(el).animationIterationCount),'infinite');
  await composer.locator('textarea').focus();
  assert.equal(await composer.evaluate(el=>getComputedStyle(el).animationName),'none');
  await composer.locator('textarea').blur();
  await page.emulateMedia({reducedMotion:"reduce"});
  assert.equal(await composer.evaluate(el=>getComputedStyle(el).animationName),'none');
  await context.close();
 });
 await check('Student FAQ finds verified forms without an AI request',async()=>{
  const context=await browser.newContext();
  const page=await context.newPage();
  let chatRequests=0;
  page.on('request',request=>{if(request.url().endsWith('/api/app/chat')) chatRequests++;});
  await page.goto(origin+'/dang-nhap');
  await login(page);
  await page.waitForURL('**/sinh-vien');
  await page.goto(origin+'/sinh-vien/faq');
  const lookup=page.getByRole('region',{name:'Tìm biểu mẫu',exact:true});
  const search=lookup.getByRole('searchbox',{name:'Tên mẫu hoặc thủ tục'});
  for(const [query,filename] of [
   ['giay xac nhan dang hoc','hethongcapgiayxacnhan'],
   ['xac nhan dang hoc tra no','mau-giay-xac-nhan-dang-hoc-thi-tra-no.pdf'],
   ['in bang diem','don-de-nghi-dang-ky-in-bang-diem'],
   ['rut hoc phan','9.don-dang-ky-vuot-rut-chuyen-lop'],
   ['phuc khao','12.don-xin-xem-xet-bai-thi'],
  ]){
   await search.fill(query);
   const link=lookup.getByRole('link',{name:'Mở PDF chính thức'});
   await link.waitFor();
   assert.ok((await link.getAttribute('href')).includes(filename));
  }
  await search.fill('không có mẫu này');
  await lookup.getByRole('status').getByText('Chưa tìm thấy mẫu phù hợp.').waitFor();
  assert.equal(chatRequests,0);
  await context.close();
 });
 await check('AI failure keeps draft; reload never automatically sends again',async()=>{
  const context=await browser.newContext();const page=await context.newPage();const requests=await mockChat(context,true);
  await page.goto(origin);await page.locator('#home-question').fill('Học phí');await page.locator('.question-composer button[type=submit]').click();await page.waitForURL('**/dang-nhap');await login(page);await page.waitForURL('**/sinh-vien/hoi-dap');await page.locator('.form-error[role=alert]').waitFor();
  await page.waitForFunction(()=>document.querySelector('textarea')?.value==='Học phí');assert.equal(await page.locator('textarea').inputValue(),'Học phí','draft after failed request');assert.equal(requests.length,1);await page.reload();await page.waitForFunction(()=>document.querySelector('textarea')?.value==='Học phí');assert.equal(requests.length,1);await context.close();
 });
}finally{
 if(browser)await browser.close();for(const p of children)if(p.exitCode===null)p.kill();
 await writeFile(path.join(evidence,'results.json'),JSON.stringify({results,errors,google:'OAuth redirect/callback simulated; no real Google sign-in',ai:'Chat API mocked; no provider call',database:'isolated SQLite',temporary},null,2));
}



