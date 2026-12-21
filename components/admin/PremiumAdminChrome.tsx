'use client';
import {useEffect,useState} from 'react';
import Image from 'next/image';
import {createPortal} from 'react-dom';
import Link from 'next/link';
import {LuChevronRight,LuLayoutDashboard,LuUserRound} from 'react-icons/lu';

type Identity={name:string;role:string};
export function PremiumAdminProfile({name,role}:Identity){return <Link href="/admin/account" className="premium-admin-profile" aria-label={`Account settings for ${name}`}><span className="premium-admin-profile__icon"><LuUserRound aria-hidden="true"/></span><span><strong>{name}</strong><small>{role}</small></span></Link>;}
export function PremiumAdminBrand(){return <Link href="/admin" className="premium-admin-brand" aria-label="Omana Projects dashboard"><Image src="/images/omana-projects-crm-logo.jpeg" width={48} height={50} alt="Omana Projects"/><span><strong>OMANA PROJECTS</strong><small>ADMIN WORKSPACE</small></span></Link>;}
export function PremiumAdminBreadcrumb({includeCurrent=true}:{includeCurrent?:boolean}){return <nav className="premium-admin-breadcrumb" aria-label="Breadcrumb"><Link href="/admin">Workspace</Link><LuChevronRight aria-hidden="true"/>{includeCurrent&&<span aria-current="page">Dashboard</span>}</nav>;}
type ChromeTargets={nav:Element;header:Element;breadcrumb:Element};
function findTargets():ChromeTargets|null{
 const nav=document.querySelector('.nav__wrap'),header=document.querySelector('.app-header__actions'),breadcrumb=document.querySelector('.app-header__step-nav-wrapper');
 return nav&&header&&breadcrumb?{nav,header,breadcrumb}:null;
}
/** Enhances only the existing root dashboard chrome; native navigation and controls remain mounted. */
export default function PremiumAdminChrome(identity:Identity){
 const [targets,setTargets]=useState<ChromeTargets|null>(null);
 useEffect(()=>{
  // Payload can mount its native sidebar and header after this widget hydrates.
  // Observe those containers so the premium chrome appears on the first login.
  const sync=()=>setTargets(previous=>{
   const next=findTargets();
   return previous?.nav===next?.nav&&previous?.header===next?.header&&previous?.breadcrumb===next?.breadcrumb?previous:next;
  });
  const observer=new MutationObserver(sync);
  observer.observe(document.body,{childList:true,subtree:true});
  sync();
  return ()=>observer.disconnect();
 },[]);
 if(!targets)return null;
 return <>{createPortal(<><PremiumAdminBrand/><Link className="premium-admin-home" href="/admin" aria-current="page"><LuLayoutDashboard aria-hidden="true"/>Dashboard Overview</Link></>,targets.nav)}{createPortal(<PremiumAdminProfile {...identity}/>,targets.header)}{createPortal(<PremiumAdminBreadcrumb includeCurrent={false}/>,targets.breadcrumb)}</>;
}
