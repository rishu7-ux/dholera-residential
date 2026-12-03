import {brokerDeploymentMode,brokerProductionOrigin} from './deployment-policy';
import { getPayloadSMTPConfiguration } from '../crm/smtp-email-config';
import { sendConfiguredSMTP } from '../crm/smtp-email-adapter';
export type BrokerMessage = { to: string; kind: 'invitation'|'otp'|'approved'|'rejected'|'correction'; value?: string };
export type BrokerDelivery = (message: BrokerMessage) => Promise<'queued'|'sent'|'failed'>;
const escape = (s:string) => s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export const deliverBrokerMessage: BrokerDelivery = async message => {
  const production=brokerDeploymentMode(process.env)==='production';
  const test=process.env.VERCEL_ENV==='preview'&&process.env.NOIDA_STAGING_MODE==='1'&&process.env.BROKER_TEST_EMAIL_ENABLED==='1';
  if(!production&&!test)return 'queued';
  if(production&&(process.env.BROKER_EMAIL_DELIVERY_ENABLED!=='1'||process.env.NOIDA_SMTP_DELIVERY_ENABLED!=='1'))return 'queued';
  if(production&&!['invitation','otp'].includes(message.kind))return 'failed';
  if(!production&&process.env.BROKER_TEST_RECIPIENT!=='rishu@omanaprojects.com')return 'failed';
  const recipient=production?message.to:process.env.BROKER_TEST_RECIPIENT!;
  if(!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(recipient))return 'failed';
  if(production&&message.kind==='invitation'){
   try{const url=new URL(message.value||'');if(url.origin!==brokerProductionOrigin||url.pathname!=='/broker-registration'||url.search||!/^#[A-Za-z0-9_-]{43}$/.test(url.hash))return 'failed';}catch{return 'failed';}
  }
  if(message.kind==='otp'&&!/^\d{6}$/.test(message.value||''))return 'failed';
  const subjects={invitation:'Complete your Omana Projects broker registration',otp:'Your Omana Projects verification code',approved:'Omana Projects broker approval',rejected:'Omana Projects broker application update',correction:'Omana Projects broker correction required'};
  try{const configuration=getPayloadSMTPConfiguration(process.env);if(!configuration)return 'failed';await sendConfiguredSMTP(configuration,{to:recipient,subject:(production?'':'[INTERNAL TEST] ')+subjects[message.kind],html:`<h1>Omana Projects</h1><p>${escape(subjects[message.kind])}</p>${message.kind==='otp'?`<p>Your code: <strong>${escape(message.value||'')}</strong>. Valid for five minutes.</p>`:message.value?`<p><a href="${escape(message.value)}">Open secure registration</a></p>`:'<p>Please sign in to your secure broker registration session for details.</p>'}<p>${production?'Secure Omana Projects broker registration.':'This is a controlled internal TEST notification.'}</p>`});return 'sent'}catch{return 'failed'}
};
export function brokerRegistrationLink(origin:string, token:string){const u=new URL('/broker-registration',brokerDeploymentMode(process.env)==='production'?brokerProductionOrigin:origin);u.hash=token;return u.toString()}
