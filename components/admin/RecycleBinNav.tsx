'use client';
import {LuTrash2} from 'react-icons/lu';
export default function RecycleBinNav({role,active,collapsed,onClick}:{role:string;active:boolean;collapsed:boolean;onClick:()=>void}){
 if(role!=='super-admin')return null;
 return <button type="button" className={`crm-nav__link${active?' crm-nav__link--active':''}`} title={collapsed?'Recycle Bin':undefined} aria-current={active?'page':undefined} onClick={onClick}><LuTrash2 aria-hidden="true"/><span>Recycle Bin</span>{active&&<span className="crm-nav__active-dot"/>}</button>;
}
