import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../../analytics.js',import.meta.url),'utf8');
function fixture(url='https://paintingwhisper.art/archive.html?q=private#fragment',navigator={},visibility='visible'){
 const calls=[],scheduled=[],events={};const document={visibilityState:visibility,addEventListener:(name,fn)=>events[name]=fn};const idle=fn=>scheduled.push(fn);
 const context={window:{requestIdleCallback:idle},requestIdleCallback:idle,setTimeout:idle,document,location:new URL(url),navigator,URL,URLSearchParams,crypto:globalThis.crypto,fetch:(url,options)=>{calls.push({url,options});return Promise.resolve();}};
 vm.runInNewContext(source,context);return {calls,scheduled,events,document};
}
export function runCollectorTests(){
 const a=fixture();assert.equal(a.calls.length,0);a.scheduled[0]();a.events.visibilitychange();assert.equal(a.calls.length,1);
 const {url,options}=a.calls[0],body=JSON.parse(options.body);assert.equal(url,'https://api.paintingwhisper.art/api/analytics/view');assert.equal(body.path,'/archive.html');assert.match(body.event_id,/^[a-f0-9]{32}$/);assert.deepEqual(Object.keys(body).sort(),['event_id','path']);assert.equal(options.credentials,'omit');assert.equal(options.referrerPolicy,'no-referrer');assert.equal(options.keepalive,true);
 for(const nav of [{webdriver:true},{doNotTrack:'1'}]){const f=fixture(undefined,nav);assert.equal(f.scheduled.length,0);assert.equal(f.calls.length,0);}
 assert.equal(fixture('https://paintingwhisper.art/admin/').scheduled.length,0);
 const hidden=fixture(undefined,{},'hidden');hidden.scheduled[0]();assert.equal(hidden.calls.length,0);hidden.document.visibilityState='visible';hidden.events.visibilitychange();assert.equal(hidden.calls.length,1);
 return ['The collector sends one deferred page load without search, referrer or credentials','The collector respects Do Not Track and excludes automation and admin pages','Hidden pages are counted once when they become visible'];
}
