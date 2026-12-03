import type {ApprovedBrokerPolicy} from './company-policy';
type Selection={businessType?:string;gstRegistrationStatus?:'registered'|'not-registered';gstNonRegistrationDeclaration?:boolean};
/** Server and portal share applicability; the approved policy, never a request,
 * selects the conditional mode. No applicant-defined exemptions are accepted. */
export function registrationDocumentRequirements(policy:ApprovedBrokerPolicy,selection:Selection):string[]{
 if(policy.optionalDocuments)return [];
 const base=policy.requiredDocuments[(selection.businessType||'individual') as keyof typeof policy.requiredDocuments];
 if(!base)throw Error('Unsupported business type');
 if(!policy.conditionalGst)return [...base];
 if(selection.gstRegistrationStatus==='registered')return [...base,'gst'];
 if(selection.gstRegistrationStatus==='not-registered'&&selection.gstNonRegistrationDeclaration===true)return [...base];
 throw Error('Select GST registration and confirm non-registration where applicable');
}
