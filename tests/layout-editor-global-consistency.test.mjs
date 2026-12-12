import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { withLayoutSettingsPatch } from "../src/components/merchant/layout-settings-patch.ts";
import { isEditedThemePersisted, isPublishedThemeVerified } from "../src/components/merchant/published-theme-verification.ts";

const read = path => readFileSync(new URL("../"+path,import.meta.url),"utf8");
const initial = () => ({name:"Loja nova",layoutId:"classico",settingsByLayout:{}});

test("new merchant Vitrine V2 retains independent desktop/mobile and section inputs across rapid updates",()=>{
 let theme = initial();
 theme = {...theme,layoutId:"vitrine2"};
 const updates = [
  {heroDesktop:"https://cdn.example/new-desktop.webp"},
  {heroMobile:"https://cdn.example/new-mobile.webp"},
  {middleDesktop:"https://cdn.example/middle-desktop.webp"},
  {middleMobile:""},
  {bottomDesktop:""},
  {bottomMobile:"https://cdn.example/bottom-mobile.webp"},
  {categoryTitle:"Compre por departamento"},
  {showCategoryRows:false},
 ];
 for(const patch of updates)theme=withLayoutSettingsPatch(theme,"vitrine2",patch);
 for(const patch of updates)for(const [k,v] of Object.entries(patch))assert.deepEqual(theme.settingsByLayout.vitrine2[k],v);
 assert.equal(theme.settingsByLayout.vitrine2.heroDesktop,"https://cdn.example/new-desktop.webp");
 assert.equal(theme.settingsByLayout.vitrine2.heroMobile,"https://cdn.example/new-mobile.webp");
 assert.notEqual(theme.settingsByLayout.vitrine2.heroDesktop,theme.settingsByLayout.vitrine2.heroMobile);
});

test("switching layouts preserves the exact edits for each layout independently",()=>{
 let t=initial();
 t=withLayoutSettingsPatch(t,"classico",{departmentTitle:"Nossas categorias"});
 t={...t,layoutId:"vitrine2"};
 t=withLayoutSettingsPatch(t,"vitrine2",{heroDesktop:"https://cdn.example/desktop.webp"});
 t=withLayoutSettingsPatch(t,"vitrine2",{heroMobile:""});
 t=withLayoutSettingsPatch(t,"colecoes",{columns:3});
 assert.equal(t.settingsByLayout.classico.departmentTitle,"Nossas categorias");
 assert.equal(t.settingsByLayout.vitrine2.heroDesktop,"https://cdn.example/desktop.webp");
 assert.equal(t.settingsByLayout.vitrine2.heroMobile,"");
 assert.equal(t.settingsByLayout.colecoes.columns,3);
});

test("save rejects silent loss of selected layout and any newly uploaded device banners",()=>{
 const next=withLayoutSettingsPatch({...initial(),layoutId:"vitrine2"},"vitrine2",{
  heroDesktop:"https://cdn.example/desktop.webp",heroMobile:"https://cdn.example/mobile.webp",
  bottomDesktop:"",showCategoryRows:false,
 });
 assert.equal(isEditedThemePersisted(next,structuredClone(next)),true);
 assert.equal(isEditedThemePersisted(next,{...structuredClone(next),layoutId:"colecoes"}),false);
 assert.equal(isEditedThemePersisted(next,{...structuredClone(next),settingsByLayout:{vitrine2:{heroDesktop:"https://cdn.example/desktop.webp"}}}),false);
 assert.equal(isEditedThemePersisted(next,{...structuredClone(next),logo:"https://cdn.example/stale-logo.webp"}),false);
});

test("publication verification rejects wrong layout and missing/stale responsive images",()=>{
 const draft=withLayoutSettingsPatch({...initial(),layoutId:"vitrine2"},"vitrine2",{
  heroDesktop:"https://cdn.example/computer.webp",
  heroMobile:"https://cdn.example/phone.webp",
 });
 assert.equal(isPublishedThemeVerified(structuredClone(draft),draft),true);
 assert.equal(isPublishedThemeVerified({...structuredClone(draft),layoutId:"colecoes"},draft),false);
 assert.equal(isPublishedThemeVerified({...structuredClone(draft),settingsByLayout:{...draft.settingsByLayout,vitrine2:{heroDesktop:draft.settingsByLayout.vitrine2.heroDesktop}}},draft),false);
 assert.equal(isPublishedThemeVerified(null,draft),false);
 assert.equal(isPublishedThemeVerified({...structuredClone(draft),logo:"https://cdn.example/outdated.webp"},draft),false);
 const reordered={...draft,settingsByLayout:{vitrine2:{heroMobile:"https://cdn.example/phone.webp",heroDesktop:"https://cdn.example/computer.webp"}}};
 assert.equal(isPublishedThemeVerified(reordered,draft),true,"key ordering must not fail verification");
});

test("all layout editors use functional patching, and publishing reads the stored row",()=>{
 const shop=read("src/components/merchant/shop-editor.tsx");
 const settings=read("src/components/merchant/settings.tsx");
 const appearance=read("src/components/merchant/appearance.tsx");
 const classic=read("src/components/merchant/classico-sections-editor.tsx");
 const v2=read("src/components/merchant/vitrine2-sections-editor.tsx");
 const options=read("src/components/merchant/layout-options.tsx");
 const saving=read("src/components/merchant/use-shop-editor-model.ts");
 assert.match(shop,/setTheme\(current => withLayoutSettingsPatch\(current, layout, patch\)\)/);
 assert.match(settings,/updateLayout=\{updateLayout\}/);
 assert.match(appearance,/Vitrine2SectionsEditor/);
 assert.match(appearance,/updateLayout=\{updateLayout\}/);
 assert.match(classic,/updateLayout\("classico", values\)/);
 assert.match(v2,/updateLayout\("vitrine2", values\)/);
 assert.match(options,/updateLayout\(id, values\)/);
 assert.match(saving,/\.select\("published"\)\.eq\("id",store\.id\)\.single\(\)/);
 assert.match(saving,/isPublishedThemeVerified\(publishedTheme,savedDraftRef\.current\)/);
 assert.match(saving,/isEditedThemePersisted\(nextTheme,persisted\)/);
});
