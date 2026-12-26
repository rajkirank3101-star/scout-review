const norm = value => typeof value === 'string' ? value.normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ') : ''
// Treat explicit limits as review holds. Mentions of the same activities can support a valid route.
const deniedFit = [
 /^no india (?:remit|responsibility)$/,
 /^(?:india is outside (?:this|the) role|(?:this|the) role does not cover india)$/,
 /^(?:no involvement|has no role) in the current edition$/,
 /^(?:events only outside india|only handles events outside india)$/,
 /^only booked (?:a|the) venue$/,
 /^no (?:event|programme|program|partnerships?) (?:duties|responsibilit(?:y|ies))$/,
 /^no partnerships? or (?:programme|program) responsibilit(?:y|ies)$/,
 /^(?:speaker only|only (?:a |the )?speaker)$/,
 /^no responsibility for (?:the )?workshop$/,
]
export function contradictsFit(text, editionYear){
 const clauses = norm(text).split(/[.!?;]+/).map(clause=>clause.trim())
 return clauses.some(clause=>{
  if(deniedFit.some(pattern=>pattern.test(clause)))return true
  const earlierEdition = clause.match(/^only supported the (\d{4}) edition$/)
  return earlierEdition!==null&&Number(earlierEdition[1])<editionYear
 })
}
