import {ZodError} from 'zod';

/** Safe, field-specific responses for the broker form; never return database details. */
export function registrationSaveFailure(error:unknown):{status:number;message:string}{
 if(error instanceof ZodError){
  const field=String(error.issues[0]?.path[0]||'');
  const messages:Record<string,string>={name:'Enter the broker or director name.',agencyName:'Enter the agency name.',address:'Enter the agency address.',phone:'Enter a valid 10-digit Indian mobile number.',email:'Use the email address from your invitation.',businessType:'Select a business type.',gstRegistrationStatus:'Select the GST registration status.',gstNonRegistrationDeclaration:'Confirm GST non-registration if applicable.',pan:'Enter a valid PAN number or leave it blank.',gst:'Enter a valid GST number or leave it blank.',rera:'Enter a valid RERA registration number or leave it blank.',consent:'Review the privacy notice and confirm consent.'};
  return {status:400,message:messages[field]||'Check the registration details and try again.'};
 }
 const reason=error instanceof Error?error.message:'';
 if(reason==='Registration session expired')return {status:401,message:'Your secure session expired. Ask the inviting salesperson to resend the invitation.'};
 if(reason==='Select GST registration and confirm non-registration where applicable')return {status:400,message:'Select GST registration or confirm non-registration before uploading documents.'};
 if(reason==='Verified email cannot be changed')return {status:400,message:'Use the email address from your invitation.'};
 if(reason==='Required document unavailable')return {status:409,message:'Upload every required document before submitting registration.'};
 if(reason==='Remove documents not applicable to this business type')return {status:409,message:'Remove documents that are not applicable to the selected business type.'};
 if(reason==='Application is not editable')return {status:409,message:'This registration has already been submitted or can no longer be edited.'};
 return {status:409,message:'Registration could not be saved. Please review your details and try again.'};
}
