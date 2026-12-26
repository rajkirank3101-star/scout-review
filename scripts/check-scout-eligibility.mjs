// Run from sites/scout-mlds-prospecting with node --test ../../output/scout-architecture/contract.test.mjs
// Offline, synthetic, no application writes. Failures are intended before remediation.
import test from 'node:test'
import assert from 'node:assert/strict'
const {researchProspect}=await import('../src/prospecting.js')
const {fixture}=await import('../lab/fixtures.mjs')
const {review}=await import('../lab/review.mjs')
function scenario(){
 const {input}=fixture(0)
 const {company,trigger,now}=input
 const {person,verification}=input.candidates[0]
 const lead={name:person.name,linkedin:person.profileUrl,title:person.employment.title,employer:company.name,verification,qualification:{rank:'P2'},sponsorshipEvidence:person.route}
 company.sponsorEvidence=trigger
 company.leads=[lead]
 const calls=[]
 const checkCrm=async(account,c)=>{calls.push(c.profileUrl);return {accountId:account.id,profileUrl:c.profileUrl,checked:true,priorOutreach:false,excluded:false}}
 const run=(providers=[])=>researchProspect(company,{now,checkCrm,providers})
 return {input,lead,person,calls,run,company}
}
test('Control • synthetic evidenced route reaches review only',async()=>{
 const {run,calls}=scenario()
 const r=await run()
 assert.deepEqual([r.status,calls.length],['ready_for_review',1])
})
for(const [label,change] of [
 ['HOLD rank',{qualification:{rank:'HOLD'},scoutPriority:'P1'}],
 ['suppression',{suppression:{reason:'do not contact'}}],
 ['HOLD status',{qualification:{status:'HOLD pending evidence'}}]
]){
 test('Control • strict saved-evidence reviewer excludes '+label,async()=>{
  const {input}=scenario()
  input.company.leads=[]
  Object.assign(input.candidates[0].person,change)
  assert.equal((await review(input)).selected.length,0)
 })
 test('Prospecting excludes '+label+' before CRM',async()=>{
  const {lead,calls,run}=scenario()
  Object.assign(lead,change)
  const r=await run()
  assert.deepEqual([r.contacts.length,calls.length],[0,0])
 })
}
test('Blocked canonical profile stays blocked after provider merge. Eligible alternative survives.',async()=>{
 const {lead,person,run,calls}=scenario()
 lead.qualification.rank='HOLD'
 const alt=structuredClone(person)
 alt.name='Alternate'
 alt.profileUrl=alt.employment.profileUrl=alt.employment.source=alt.route.profileUrl='https://www.linkedin.com/in/lab-alt'
 const duplicate={...person,profileUrl:person.profileUrl+'/?trk=duplicate'}
 const r=await run([{id:'public',source:'synthetic',discoveryOnly:true,search:()=>({contacts:[duplicate,alt]})}])
 assert.deepEqual([r.contacts.map(c=>c.profileUrl),calls],[[alt.profileUrl],[alt.profileUrl]])
})
test('Five physical HOLD rows consume storage capacity but cannot be offered as candidates',async()=>{
 const {company,lead,run,calls}=scenario()
 company.leads=Array.from({length:5},(_,i)=>{
  const p=structuredClone(lead)
  p.name='Held '+i
  p.linkedin=p.sponsorshipEvidence.profileUrl='https://www.linkedin.com/in/held-'+i
  p.verification.boxUrl=p.linkedin+'/details/experience/'
  p.qualification.rank='HOLD'
  return p
 })
 const r=await run()
 assert.deepEqual([r.contacts.length,calls.length],[0,0])
})
test('Alternate account name must not bypass the campaign exclusion',async()=>{
 const {company,run,calls}=scenario()
 company.aliases=['Paytm']
 const r=await run()
 assert.deepEqual([r.contacts.length,calls.length,r.handoff],[0,0,'blocked'])
})
test('Control • strict reviewer accepts the unchanged positive fixture',async()=>{
 const {input}=fixture(0)
 assert.equal((await review(input)).selected.length,1)
})
test('A second source can block an already selected contact',async()=>{
 const {run,person,calls}=scenario()
 const r=await run([{id:'public',source:'synthetic',discoveryOnly:true,search:()=>({contacts:[{...person,suppression:true}]})}])
 assert.deepEqual([r.contacts.length,calls.length],[0,0])
})
test('A previously ended role cannot be cleared by an unrelated relay claim',async()=>{
 const {lead,person,run,calls}=scenario()
 lead.verification.boxCheck='former_employee'
 const r=await run([{id:'public',source:'synthetic',discoveryOnly:true,search:()=>({contacts:[person]})}])
 assert.deepEqual([r.contacts.length,calls.length],[0,0])
})
test('A denied profile stays blocked when a later provider gives a positive signal', async () => {
 const { run, person, calls, company } = scenario();
 company.leads = [];
 const providers = [
   { id: 'clay', discoveryOnly: true, search: () => ({ contacts: [{ ...person, suppression: true }] }) },
   { id: 'public', discoveryOnly: true, search: () => ({ contacts: [person] }) },
 ];
 const result = await run(providers);
 assert.deepEqual([result.contacts.length, calls.length], [0, 0]);
});
test('Missing identity and malformed roster cannot reach CRM', async () => {
 const { run, company, lead, calls } = scenario();
 lead.linkedin = '';
 assert.equal((await run()).contact, null);
 company.leads = [null];
 assert.equal((await run()).handoff, 'blocked');
 assert.deepEqual(calls, []);
});
