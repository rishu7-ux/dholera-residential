import assert from 'node:assert/strict';
import {test} from 'node:test';
import React from 'react';
import {Window} from 'happy-dom';
import {PermanentLeadDeleteForm,type DeleteConfirmationValues} from '../../components/brokers/PermanentLeadDeleteDialog';

test('actual form submission handles browser-filled values, whitespace, visible errors and broker classification',async()=>{
 const window=new Window({url:'https://synthetic.example.invalid'}),names=['window','document','navigator','HTMLElement','HTMLInputElement','HTMLTextAreaElement','Event','MouseEvent','FormData','IS_REACT_ACT_ENVIRONMENT'];
 const prior=new Map(names.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
 for(const name of names)Object.defineProperty(globalThis,name,{configurable:true,writable:true,value:name==='IS_REACT_ACT_ENVIRONMENT'?true:name==='window'?window:Reflect.get(window,name)});
 const {createRoot}=await import('react-dom/client'),container=window.document.createElement('div');window.document.body.appendChild(container);const root=createRoot(container as unknown as HTMLElement);
 const submitted:DeleteConfirmationValues[]=[];let cancels=0;
 function Harness({entity='lead',busy=false}:{entity?:'lead'|'broker';busy?:boolean}){const [error,setError]=React.useState('');return <PermanentLeadDeleteForm name="SYNTHETIC" entity={entity} busy={busy} error={error} onValidationError={setError} onCancel={()=>{cancels++}} onConfirm={values=>submitted.push(values)}/>;}
 const field=(name:string)=>container.querySelector(`[name="${name}"]`) as unknown as HTMLInputElement;
 async function submit(){await React.act(async()=>{container.querySelector('form')!.dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));});}
 try{
  await React.act(async()=>root.render(<Harness/>));
  assert.equal((container.querySelector('[type=submit]') as unknown as HTMLButtonElement).disabled,false);
  // Browser autofill deliberately changes DOM values without input/change events.
  field('confirmation').value=' DELETE ';field('reason').value='  SYNTHETIC fake lead removal reason  ';
  await submit();assert.deepEqual(submitted,[{confirmation:'DELETE',reason:'SYNTHETIC fake lead removal reason',disposable:false}]);
  field('confirmation').value='delete';await submit();assert.equal(submitted.length,1);assert.match(container.querySelector('[role=alert]')!.textContent,/Type DELETE in capital/);
  field('confirmation').value='DELETE';field('reason').value='short';await submit();assert.equal(submitted.length,1);assert.match(container.querySelector('[role=alert]')!.textContent,/10–500/);
  field('reason').value='SYNTHETIC corrected valid reason';await submit();assert.equal(submitted.length,2);
  await React.act(async()=>root.render(<Harness key="busy" busy/>));field('confirmation').value='DELETE';field('reason').value='SYNTHETIC valid reason';await submit();assert.equal(submitted.length,2);assert.equal((container.querySelector('[type=submit]') as unknown as HTMLButtonElement).disabled,true);
  await React.act(async()=>root.render(<Harness key="broker" entity="broker"/>));field('confirmation').value='DELETE';field('reason').value='SYNTHETIC disposable broker reason';await submit();assert.equal(submitted.length,2);assert.match(container.querySelector('[role=alert]')!.textContent,/Confirm that this broker/);
  field('disposable').checked=true;await submit();assert.equal(submitted.length,3);assert.equal(submitted[2].disposable,true);
  await React.act(async()=>{(container.querySelector('button[type=button]') as unknown as HTMLButtonElement).click();});assert.equal(cancels,1);assert.equal(submitted.length,3);
 }finally{await React.act(async()=>root.unmount());await window.happyDOM.close();for(const [name,descriptor] of prior)if(descriptor)Object.defineProperty(globalThis,name,descriptor);else Reflect.deleteProperty(globalThis,name);}
});
