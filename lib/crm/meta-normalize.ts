/** IDs must arrive as text: numeric cells can irreversibly lose precision. */
export function normalizeMetaId(value:unknown){
 if(typeof value!=='string')throw Error('Meta ID must be text');
 const id=value.trim().replace(/^'(?=\w)/,'').replace(/^(?:l|f|lead|form|id|ag|as|c|ad|adset|campaign):\s*/i,'');
 if(!/^\d{1,40}$/.test(id))throw Error('Invalid Meta ID');
 return id.replace(/^0+(?=\d)/,'');
}
export function normalizeMetaPhone(value:unknown){
 if(typeof value!=='string')throw Error('Phone must be text');
 let phone=value.trim().replace(/^'/,'').replace(/^p:\s*/i,'');
 if(!/^\+?[\d\s().-]+$/.test(phone))throw Error('Invalid phone');
 phone=phone.replace(/\D/g,'').replace(/^00/,'');
 if(/^91\d{10}$/.test(phone))phone=phone.slice(2);
 if(/^0\d{10}$/.test(phone))phone=phone.slice(1);
 if(!/^\d{8,15}$/.test(phone))throw Error('Invalid phone');
 return phone;
}
export function metaPhoneAliases(phone:string){return /^\d{10}$/.test(phone)?[phone,'91'+phone,'+91'+phone,'+91 '+phone,'0'+phone]:[phone,'+'+phone];}
