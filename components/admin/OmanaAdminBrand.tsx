import Image from "next/image";
import Link from "next/link";

const logoPath = "/images/omana-projects-crm-logo.jpeg";

export function OmanaLogo() {
  return <Image className="omana-admin-logo" src={logoPath} alt="Omana Projects" width={116} height={120} />;
}

export function OmanaIcon() {
  return <Image className="omana-admin-icon" src={logoPath} alt="Omana Projects" width={34} height={35} />;
}

export function OmanaLoginFooter() {
  return <p className="omana-login-footer">© {new Date().getFullYear()} Omana Projects. All rights reserved.</p>;
}

export function OmanaSettingsBrand() {
  return (
    <div className="omana-settings-brand">
      <div className="omana-settings-brand__identity">
        <OmanaIcon />
        <strong>Omana Projects CRM</strong>
      </div>
      <Link href="/admin/account">Account settings</Link>
    </div>
  );
}
