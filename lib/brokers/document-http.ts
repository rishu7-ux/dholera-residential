import {brokerContext,brokerDatabase} from './runtime';
import {canVerify,digest} from './policy';
import {registrationSession} from './registration';
export {boundedDocumentBody} from './document-body';
import type {DocumentPrincipal} from './document-store';
export function brokerSessionCookie(request:Request){return request.headers.get('cookie')?.split(';').map(v=>v.trim()).find(v=>v.startsWith('__Host-omana-broker='))?.slice('__Host-omana-broker='.length)||''}
export async function externalDocumentContext(request:Request){
 const state=await brokerDatabase(),raw=brokerSessionCookie(request),session=await registrationSession(state,raw);
 if(!session)throw Error('Registration authentication required');
 return {state,brokerId:String(session.broker),principal:{type:'external',filter:{_id:session.broker},role:'external-broker',sessionHash:digest(raw)} as DocumentPrincipal};
}
export async function staffDocumentContext(request:Request){
 const state=await brokerContext(request);if(!state||!canVerify(state.actor))throw Error('Document access denied');
 return {state,principal:{type:'staff',filter:state.filter,id:String(state.actor.id),role:state.actor.role||'super-admin'} as DocumentPrincipal};
}
