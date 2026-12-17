/** Same support destination in the platform chrome and the mobile navigation sheet. */
export function PlatformSupportLink({mobile=false,className="",foundation=false}:{mobile?:boolean;className?:string;foundation?:boolean}){
 return <a className={[foundation?"pt-support-link":"platform-support",className].filter(Boolean).join(" ")} data-platform-support-link="" data-shell-support={mobile||undefined} href="https://wa.me/5562992513595" aria-label="Suporte da Katáluu pelo WhatsApp" target="_blank" rel="noopener noreferrer">
   <span>Suporte</span><img src="/storefront-brands/whatsapp.svg" alt="" width={28} height={28}/>
 </a>;
}
