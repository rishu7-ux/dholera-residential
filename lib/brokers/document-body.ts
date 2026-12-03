import {maxDocumentBytes,documentLimitLabel} from './document-limits';
export async function boundedDocumentBody(request:Request){
 const length=request.headers.get('content-length');if(length&&(!/^\d+$/.test(length)||Number(length)>maxDocumentBytes))throw Error(`Document exceeds ${documentLimitLabel}`);
 if(!request.body)throw Error('Document required');const reader=request.body.getReader(),parts:Uint8Array[]=[];let size=0;
 try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxDocumentBytes){await reader.cancel();throw Error(`Document exceeds ${documentLimitLabel}`)}parts.push(value)}if(!size)throw Error('Document required');return Buffer.concat(parts.map(p=>Buffer.from(p)),size)}finally{reader.releaseLock()}
}
