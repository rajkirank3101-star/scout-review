import {offer,accountId} from "../src/prospecting.js"
const now=Date.parse("2026-12-20T12:00:00Z")
const cases=['valid','team_only','wrong_source','stale','wrong_employer','conflict','speaker','apj','no_full','suppression','alias','missing_date','partial_company','unknown_crm','no_remit','missing_checkpoint','duplicate','wrong_name','valid_owner','valid_evaluator']
export function fixture(i){
 const scenario=cases[i%cases.length], name='Lab '+i, account={name}, profileUrl='https://www.linkedin.com/in/lab-'+i
 const company={name,website:'lab'+i+'.example',leads:[],rank:2}
 const source='https://event.example/'+i
 const trigger={account,source,event:'Dev Lab',region:'india',date:'2026-12-01',activity:'sponsor',kind:'organizer_roster',audience:'developer'}
 const title='India Events Lead', person={name:'Person '+i,profileUrl,
 employment:{account,profileUrl,current:true,checkedAt:'2026-12-15',title,employer:name,kind:'current_profile_experience',source:profileUrl},
 route:{account,profileUrl,source,offer,kind:scenario==='valid_owner'?'sponsorship_owner':'regional_events',region:'india',reason:'Leads India partner events',date:'2026-12-01',indiaRemit:{source,responsibility:'India partner events'}}}
 const verification={boxCheck:'match',boxTitle:title,boxEmployer:name,boxUrl:profileUrl+'/details/experience/',boxChecked:'2026-12-15T12:00:00Z',boxRoleDates:'Feb 2024 - Present',boxFullFetch:true}
 const input={unresolvedOwner:false,now,company,trigger,checkpoint:'fixture-v1',companyCheck:{name,full:true,source,checkedAt:'2026-12-15'},roster:[],comparison:'Only one distinct route after three lanes',candidates:[{person,verification,observedName:person.name,crm:'clear'}]}
 input.discovery={account:accountId(company),offer,checkpoint:input.checkpoint,profiles:[profileUrl],
  checks:['history','commercial','changes','programme','activity'].map(lane=>({
   lane,source:source+'/'+lane,date:'2026-12-15',outcome:lane==='changes'?'no_match':'found',
   finding:lane==='changes'?'No recent replacement on fixture roster':'Fixture event evidence for '+lane,resolved:true
  }))}
 const c=input.candidates[0]
 switch(scenario){
 case 'team_only':person.employment.kind='official_team';delete c.verification;break
 case 'wrong_source':verification.boxUrl='https://linkedin.com/in/other/details/experience/';break
 case 'stale':verification.boxChecked=person.employment.checkedAt='2025-01-01';break
 case 'wrong_employer':person.employment.employer='Other';break
 case 'conflict':person.employerConflict=true;break
 case 'speaker':person.route.kind='speaker';break
 case 'apj':person.route.region='apj';delete person.route.indiaRemit;break
 case 'no_full':verification.boxFullFetch=false;break
 case 'suppression':c.crm='suppressed';break
 case 'alias':company.aliases=['Paytm'];break
 case 'missing_date':delete person.route.date;break
 case 'partial_company':input.companyCheck.full=false;break
 case 'unknown_crm':c.crm='unknown';break
 case 'no_remit':delete person.route.indiaRemit;break
 case 'missing_checkpoint':input.checkpoint='';break
 case 'duplicate':input.roster.push({account:'Other',linkedin:profileUrl+'/?trk=123'});break
 case 'wrong_name':c.observedName='Other';break
 }
 return {input,scenario,expected:scenario.startsWith('valid')}
}
