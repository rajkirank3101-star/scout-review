import { accountBlock, personBlock as restricted } from '../src/eligibility.js'
// Offline only. No network adapters, write path or authority to release.
import {createHash} from 'node:crypto'
import {authenticatedEmployment, excludedFromMlds, recheckDays} from '../src/research.js'
import {accountId, researchProspect, offer, evidenceUrl} from '../src/prospecting.js'

const norm=x=>typeof x==='string'?x.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase():''
const slug=x=>norm(x).match(/^https:\/\/(?:[a-z]+\.)?linkedin\.com\/in\/([a-z0-9][a-z0-9-]*)\/?(?:[?#].*)?$/)?.[1]
const hash=serialized=>createHash('sha256').update(serialized).digest('hex')
const source=x=>typeof x==='string'&&/^https:\/\//i.test(x)&&Boolean(evidenceUrl(x))
const day=86400000
const record=x=>x!=null&&typeof x==='object'&&!Array.isArray(x)
const timePattern=/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/i
function recent(d,now,days){
 if(typeof d!=='string')return false
 const t=Date.parse(d)
 return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===d&&now>=t&&now-t<days*day
}
function currentStamp(d,now){
 if(typeof d!=='string'||!timePattern.test(d))return false
 const age=now-Date.parse(d)
 return age>=0&&age<recheckDays*day
}
export function hints(company){
 const rows=company?.developerEventEvidence?.listings
 if(!Array.isArray(rows))return []
 return rows.filter(x=>source(x?.url)&&norm(x.event))
 .map(({url,event,cell})=>({url,event,cell,gap:'confirm edition, activity, entity, audience and date'}))
}
function host(value){
 const text=norm(value)
 if(!text)return ''
 try{
  const url=new URL(text.includes('://')?text:'https://'+text)
  if(url.username||url.password||!['http:','https:'].includes(url.protocol))return ''
  return url.hostname.replace(/^www\./,'').replace(/\.$/,'')
 }catch{return ''}
}
function entity(company){
 if(accountBlock(company))return null
 const names=[company.name,...(company.aliases??[])].map(norm)
 const websites=[company.website,company.domain].filter(x=>x!==undefined&&x!==null)
 const domains=websites.map(host)
 if(names.some(name=>!name||excludedFromMlds({name}))||domains.includes('')||
    [...names.map(host),...domains].some(x=>/(^|\.)paytm\.com$/.test(x)))return null
 return {
  names,
  matches:identity=>record(identity)&&names.includes(norm(identity.name))&&
   (identity.id===undefined||identity.id===accountId(company))&&
   (identity.domain===undefined||domains.includes(host(identity.domain)))
 }
}
function verifiedRole(v,p,e,id,now){
 if(!record(v)||restricted(v)||!['match','title_differs'].includes(v.boxCheck)||
    !record(e)||e.current!==true||!['direct_profile_check','current_profile_experience'].includes(e.kind)||
    (slug(e.source)!==id&&e.source!==v.boxUrl)||
    v.boxFullFetch!==true||!currentStamp(v.boxChecked,now)||v.boxChecked.slice(0,10)!==e.checkedAt||
    !authenticatedEmployment({linkedin:p.profileUrl,title:e.title,employer:e.employer,verification:v}))return false
 if(v.boxProfileUrl!==undefined&&slug(v.boxProfileUrl)!==id)return false
 if(v.boxExperienceUrl!==undefined&&v.boxExperienceUrl!==v.boxUrl)return false
 if(v.boxFullFetchAt!==undefined&&(!currentStamp(v.boxFullFetchAt,now)||
    v.boxFullFetchAt.slice(0,10)!==e.checkedAt))return false
 // A recent contradictory receipt requires reconciliation. Older observations are historical.
 const w=v.workEvidence
 if(w!=null){
  if(!record(w)||typeof w.checkedAt!=='string'||!timePattern.test(w.checkedAt)||!Number.isFinite(Date.parse(w.checkedAt)))return false
  if(Date.parse(w.checkedAt)>=Date.parse(v.boxChecked)&&(!currentStamp(w.checkedAt,now)||
     !authenticatedEmployment({linkedin:p.profileUrl,title:e.title,employer:e.employer,verification:{workEvidence:w}})))return false
 }
 return true
}
function hasFit(route,company,id,now){
 const remit=route?.indiaRemit
 return record(route)&&company.matches(route.account)&&source(route.source)&&recent(route.date,now,91)&&
  record(remit)&&source(remit.source)&&norm(remit.responsibility)&&
  (remit.profileUrl===undefined||slug(remit.profileUrl)===id)&&
  (remit.account===undefined||company.matches(remit.account))&&
  (remit.region===undefined||norm(remit.region)==='india')&&
  (remit.offer===undefined||remit.offer===offer)
}
import {contradictsFit} from '../src/fit.js'
// Structural preflight only. A reviewer must substantiate the referenced findings.
function compared(d,company,checkpoint,ids,now){
 if(!record(d)||d.account!==accountId(company)||d.offer!==offer||d.checkpoint!==checkpoint||
    !Array.isArray(d.profiles)||!Array.isArray(d.checks))return false
 const expected=new Set(ids.filter(Boolean))
 const observed=new Set(d.profiles.map(slug))
 if(!expected.size||expected.size!==observed.size||observed.size!==d.profiles.length||
    [...expected].some(id=>!observed.has(id)))return false
 const remaining=new Set(['history','commercial','changes','programme','activity'])
 for(const c of d.checks){
  if(!record(c)||!remaining.delete(c.lane)||!source(c.source)||!recent(c.date,now,91)||
     !['found','no_match'].includes(c.outcome)||!norm(c.finding)||c.resolved!==true)return false
 }
 return remaining.size===0
}
export async function review(input){
 const {company,now,checkpoint,companyCheck,trigger,roster,candidates,comparison}=input??{}
 const result={selected:[],holds:[],outreach:'blocked',writes:0}
 function hold(reason,index=null){result.holds.push({index,reason});return result}
 if(!norm(checkpoint)||!Number.isSafeInteger(now)||!Number.isFinite(new Date(now).getTime()))return hold('checkpoint')
 const account=entity(company)
 if(!account)return hold('scope')
 if(restricted(companyCheck)||companyCheck?.full!==true||companyCheck.name!==company.name||!account.matches(companyCheck)||
    !source(companyCheck.source)||!recent(companyCheck.checkedAt,now,recheckDays))return hold('company_check')
 if(!Array.isArray(roster)||roster.some(x=>!slug(x?.linkedin)||!norm(x.account)))return hold('roster')
 if(!Array.isArray(candidates)||!candidates.length)return hold('discovery')
 if(input.unresolvedOwner!==false)return hold('comparison')
 if(!account.matches(trigger?.account)||!source(trigger.source)||!recent(trigger.date,now,91))return hold('trigger')
 const ids=candidates.map(x=>slug(x?.person?.profileUrl))
 if(!compared(input.discovery,company,checkpoint,ids,now))return hold('comparison')
 const editionYear=Number(trigger.date.slice(0,4))
 if(input.discovery.checks.some(check=>contradictsFit(check.finding,editionYear)))return hold('contradictory_evidence')
 const seen=new Set(), repeated=new Set()
 for(const id of ids){if(seen.has(id))repeated.add(id);seen.add(id)}
 const existing=new Set(roster.map(x=>slug(x.linkedin)))
 const slots=Math.max(0,5-roster.filter(x=>account.names.includes(norm(x.account))).length)
 const eligible=[]
 for(const [index,c] of candidates.entries()){
  const id=ids[index],p=c?.person,e=p?.employment,r=p?.route,v=c?.verification
  if(!id||!norm(p.name)||norm(p.name)!==norm(c.observedName)){hold('identity',index);continue}
  if(existing.has(id)||repeated.has(id)){hold('reconcile_profile',index);continue}
  if(c.crm!=='clear'||restricted(c)||restricted(p)){hold('crm',index);continue}
  if(!account.matches(e?.account)||!verifiedRole(v,p,e,id,now)){hold('experience',index);continue}
  if(!hasFit(r,account,id,now)){hold('dated_india_fit',index);continue}
  if(contradictsFit(r.reason,editionYear)||contradictsFit(r.indiaRemit.responsibility,editionYear)){
   hold('contradictory_evidence',index);continue
  }
  const out=await researchProspect(company,{now,primary:()=>({contacts:[p],accountEvidence:[trigger]})})
  if(!out.contact){hold('pilot_evidence',index);continue}
  const priority=r.kind==='sponsorship_owner'?'P1':r.kind==='evidenced_referral'?'P3':'P2'
  eligible.push({index,priority,evidence:{experience:v.boxUrl,checked:v.boxChecked,dates:v.boxRoleDates,trigger:out.accountEvidence,route:out.contact.contactEvidence,date:r.date}})
 }
 // Count only plausible, distinct routes. Slugs without supporting evidence cannot fill a comparison.
 if(eligible.length<3&&!norm(comparison))return hold('comparison')
 eligible.sort((a,b)=>a.priority.localeCompare(b.priority)||b.evidence.date.localeCompare(a.evidence.date)||a.index-b.index)
 result.selected=eligible.slice(0,slots)
 for(const x of eligible.slice(slots))hold('capacity',x.index)
 return result
}
// Session-local, bounded and content-addressed. Key changes on any changed JSON input.
export function session(){
 const cache=new Map()
 return async input=>{
  let serialized
  try{serialized=JSON.stringify(input)??'null'}
  catch{return {selected:[],holds:[{reason:'malformed_input',index:null}],outreach:'blocked',writes:0,hit:false}}
  // Session is bound to this exact evaluator and offer. Parse the snapshot only on a miss.
  const key=hash(serialized)
  if(cache.has(key))return {...structuredClone(cache.get(key)),hit:true}
  const decision=await review(JSON.parse(serialized))
  if(cache.size>=100)cache.delete(cache.keys().next().value)
  cache.set(key,structuredClone(decision))
  return {...decision,hit:false}
 }
}
