import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { posix as path } from 'node:path';
const require = createRequire(import.meta.url);
const postcss = require('postcss'); // already locked through Vite; no new package
const ts = require('typescript');

export const metrics = ['cssFiles','cssBytes','unlayeredRules','visualLiterals','elementSelectors','maxWidth','important','inlineStyles','structuralSelectors','literalDurations','idSelectors','vh'];
export const keys = [...metrics,'inlineObjects','inlineDirect','componentFiles','classSelectors','legacyClassReferences','tokenDefinitions','tokenReferences','legacyImports','embeddedStyles','embeddedBytes','otherStylesheets','cssRules','cssDeclarations','unlayeredKeyframes','containerMaxWidth'];
const zero = () => Object.fromEntries(keys.map(k => [k,0]));
const sorted = values => [...new Set(values)].sort();
const count = (s,re) => [...s.matchAll(re)].length;
const add = (a,b) => { for (const k of keys) a[k] += b[k] || 0; return a; };
const stylesheet = /\.(?:css|scss|sass|less|styl|stylus)$/i;
const code = /\.(?:[cm]?[jt]sx?|html?|vue|svelte)$/i;
const oldPrefix = /^(?:vt|ka|kd|kt|km|kl|kat|ss|vs|first|commercial|merchant|appearance|orders|cl|sg|v2|vitrina)-/;
const legacyImport = /(?:\.css(?:[?#]|$)|^tailwindcss(?:\/|$)|(?:^|\/)ui\/vitrina(?:\/|$))/i;
const tokenRef = /var\(\s*(--[\w-]+)/g;
const length = /(?<![\w-])[+-]?(?:\d*\.\d+|\d+)(?:px|r?em|r?lh|ch|ex|cap|ic|pt|pc|cm|mm|in|q|[dls]?v[wh]|vmin|vmax|cqw|cqh|cqi|cqb|cqmin|cqmax)\b/gi;
const time = /(?<![\w-])[+-]?(?:\d*\.\d+|\d+)(?:ms|s)\b/gi;
const viewportHeight = /(?<![\w-])[+-]?(?:\d*\.\d+|\d+)vh\b/gi;
const visualNumber = /^(?:font(?:-weight|-size|-stretch)?|line-height|opacity|z-index|order|aspect-ratio|flex(?:-grow|-shrink)?|scale|zoom|stroke-width|letter-spacing|word-spacing|grid-template-\w+|grid-auto-\w+)$/i;
const colorProperty = /(?:color|background|border|outline|shadow|fill|stroke|accent|decoration|--)/i;
const cssColors = /\b(?:aliceblue|antiquewhite|aqua|aquamarine|azure|beige|bisque|black|blanchedalmond|blue|blueviolet|brown|burlywood|cadetblue|chartreuse|chocolate|coral|cornflowerblue|cornsilk|crimson|cyan|darkblue|darkcyan|darkgoldenrod|darkgray|darkgrey|darkgreen|darkkhaki|darkmagenta|darkolivegreen|darkorange|darkorchid|darkred|darksalmon|darkseagreen|darkslateblue|darkslategray|darkslategrey|darkturquoise|darkviolet|deeppink|deepskyblue|dimgray|dimgrey|dodgerblue|firebrick|floralwhite|forestgreen|fuchsia|gainsboro|ghostwhite|gold|goldenrod|gray|grey|green|greenyellow|honeydew|hotpink|indianred|indigo|ivory|khaki|lavender|lavenderblush|lawngreen|lemonchiffon|lightblue|lightcoral|lightcyan|lightgoldenrodyellow|lightgray|lightgrey|lightgreen|lightpink|lightsalmon|lightseagreen|lightskyblue|lightslategray|lightslategrey|lightsteelblue|lightyellow|lime|limegreen|linen|magenta|maroon|mediumaquamarine|mediumblue|mediumorchid|mediumpurple|mediumseagreen|mediumslateblue|mediumspringgreen|mediumturquoise|mediumvioletred|midnightblue|mintcream|mistyrose|moccasin|navajowhite|navy|oldlace|olive|olivedrab|orange|orangered|orchid|palegoldenrod|palegreen|paleturquoise|palevioletred|papayawhip|peachpuff|peru|pink|plum|powderblue|purple|rebeccapurple|red|rosybrown|royalblue|saddlebrown|salmon|sandybrown|seagreen|seashell|sienna|silver|skyblue|slateblue|slategray|slategrey|snow|springgreen|steelblue|tan|teal|thistle|tomato|turquoise|violet|wheat|white|whitesmoke|yellow|yellowgreen)\b/i;
function isLiteral(prop,value) {
  const v = value.replace(/\/\*[\s\S]*?\*\//g,'').replace(/url\((?:"[^"]*"|'[^']*'|[^)]*)\)/gi,'').replace(/--[\w-]+/g,'');
  if (/#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{4}|[0-9a-f]{3})(?![\w-])/i.test(v) || /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|(?:repeating-)?(?:linear|radial|conic)-gradient)\(/i.test(v)) return true;
  if (colorProperty.test(prop) && cssColors.test(v)) return true;
  if ([...v.matchAll(length)].some(m => parseFloat(m[0]) !== 0 && !(Math.abs(parseFloat(m[0])) === 1 && m[0].toLowerCase() === '1px' && /^(?:border|outline)(?:-|$)/.test(prop)))) return true;
  if ([...v.matchAll(/(?<![\w-])[+-]?(?:\d*\.\d+|\d+)%/g)].some(m => ![0,100].includes(parseFloat(m[0])))) return true;
  if ([...v.matchAll(time)].some(m => parseFloat(m[0]) !== 0)) return true;
  if (visualNumber.test(prop) && /(?<![\w-])[+-]?(?:\d*\.\d+|\d+)(?![\w-])/.test(v)) return true;
  return /^(?:font-family|font)$/.test(prop) && !/^(?:inherit|initial|unset|revert(?:-layer)?|var\(\s*\))$/i.test(v.trim()) && /[a-zA-Z"']/.test(v.replace(/var\(\s*\)/g,''));
}
// Tokenize selector syntax without interpreting declarations, comments or attribute values.
function selectorStats(selector) {
  const clean = selector.replace(/\/\*[\s\S]*?\*\//g,'').replace(/\[(?:[^\]"'\\]|\\.|"(?:\\.|[^"])*"|'(?:\\.|[^'])*')*\]/g,'[]');
  const names = [...clean.matchAll(/\.((?:\\.|[\w-])+)/g)].map(m=>m[1]);
  const ids = count(clean,/#(?:\\.|[\w-])+/g);
  const bare = clean.replace(/[.#](?:\\.|[\w-])+/g,'').replace(/::?(?:\\.|[\w-])+/g,'').replace(/\[\]/g,'');
  const elements = [...bare.matchAll(/(?:^|[\s>+~,(|])([a-zA-Z_][\w-]*)(?=$|[\s>+~,)\[.*#|:])/g)].map(m=>m[1]).filter(x=>!['from','to','odd','even','n','of'].includes(x.toLowerCase()));
  return {names,ids,elements,structural:count(clean.replace(/:nth-(?:last-)?(?:child|of-type)\([^)]*\)/gi,':nth-child'),/[>+~]|:(?:nth-(?:last-)?(?:child|of-type)|first-child|last-child|only-child|first-of-type|last-of-type|only-of-type)\b/gi)+count(clean,/[\w)\]]\s+(?=[a-zA-Z_][\w-]*(?:[.#:\[\s>+~,)]|$))/g)};
}
function ancestor(node,predicate) { for(let p=node.parent;p;p=p.parent) if(predicate(p)) return true; return false; }
export function inspect(file,body) {
  const m=zero(), details={classes:[],prefixes:[],tokens:[],tokenUses:[],imports:[],inline:[],dynamicClasses:[],elements:[],hits:[]};
  const hit=(key,line,detail,n=1)=>{m[key]+=n;details.hits.push({key,line,detail:detail.slice(0,220),count:n});};
  const importPath=(value,line,cssImport=false)=>{details.imports.push(value);if(cssImport||legacyImport.test(value))hit('legacyImports',line,value);};
  const css=file.toLowerCase().endsWith('.css');
  if(css) {
    m.cssFiles=1; m.cssBytes=Buffer.byteLength(body);
    const root=postcss.parse(body,{from:file});
    root.walkRules(r=>{
      const line=r.source.start.line, sel=r.selector;
      if(ancestor(r,p=>p.type==='atrule'&&/keyframes$/i.test(p.name)))return;
      m.cssRules++;
      if(!ancestor(r,p=>p.type==='atrule'&&p.name.toLowerCase()==='layer'))hit('unlayeredRules',line,sel);
      const s=selectorStats(sel);details.classes.push(...s.names);m.classSelectors+=s.names.length;
      if(s.ids)hit('idSelectors',line,sel,s.ids);
      const reset=ancestor(r,p=>p.type==='atrule'&&p.name.toLowerCase()==='layer'&&p.params.trim()==='reset');
      if(!reset&&s.elements.length){details.elements.push(...s.elements);hit('elementSelectors',line,sel,s.elements.length);}
      if(s.structural)hit('structuralSelectors',line,sel,s.structural);
    });
    root.walkAtRules(a=>{
      const name=a.name.toLowerCase(),line=a.source.start.line;
      if(name==='media'||name==='container') {const n=count(a.params,/\(\s*max-width\s*:|\bwidth\s*<=?|>=?\s*width\b/gi);if(n)hit(name==='media'?'maxWidth':'containerMaxWidth',line,a.params,n);}
      if(/keyframes$/i.test(name)&&!ancestor(a,p=>p.type==='atrule'&&p.name.toLowerCase()==='layer'))hit('unlayeredKeyframes',line,a.params);
      if(name==='scope'){const s=selectorStats(a.params);details.classes.push(...s.names);m.classSelectors+=s.names.length;if(s.ids)hit('idSelectors',line,a.params,s.ids);if(s.elements.length)hit('elementSelectors',line,a.params,s.elements.length);if(s.structural)hit('structuralSelectors',line,a.params,s.structural);}
      if(name==='import'){const v=a.params.match(/^(?:url\(\s*)?["']([^"']+)["']|^url\(\s*([^\s)]+)/i);importPath(v?.[1]||v?.[2]||a.params,line,true);}
    });
    root.walkDecls(d=>{
      const line=d.source.start.line,v=d.value,p=d.prop;m.cssDeclarations++;
      if(d.important)hit('important',line,p+': '+v);
      if(p.startsWith('--')){m.tokenDefinitions++;details.tokens.push({name:p,value:v,line});}
      for(const t of v.matchAll(tokenRef)){details.tokenUses.push(t[1]);m.tokenReferences++;}
      if(isLiteral(p,v))hit('visualLiterals',line,p+': '+v);
      const durations=count(v,time);if(durations)hit('literalDurations',line,p+': '+v,durations);
      const vh=count(v,viewportHeight);if(vh)hit('vh',line,p+': '+v,vh);
    });
  } else if(stylesheet.test(file)) {m.otherStylesheets=1;m.embeddedBytes=Buffer.byteLength(body);}
  else if(/\.(?:html?|vue|svelte)$/i.test(file)) {
    for(const block of body.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)){m.embeddedStyles++;m.embeddedBytes+=Buffer.byteLength(block[1]);}
    for(const style of body.matchAll(/\bstyle\s*=\s*(?:"[^"]*"|'[^']*')/gi)){m.embeddedStyles++;m.embeddedBytes+=Buffer.byteLength(style[0]);}
  } else if(code.test(file)) {
    const source=ts.createSourceFile(file,body,ts.ScriptTarget.Latest,true);
    let component=/\.[jt]sx$/i.test(file);
    const line=n=>source.getLineAndCharacterOfPosition(n.getStart(source)).line+1;
    const visit=n=>{
      if(ts.isJsxElement(n)||ts.isJsxSelfClosingElement(n)||ts.isJsxFragment(n))component=true;
      if(ts.isImportDeclaration(n)||ts.isExportDeclaration(n)){if(n.moduleSpecifier&&ts.isStringLiteral(n.moduleSpecifier))importPath(n.moduleSpecifier.text,line(n));}
      if(ts.isCallExpression(n)&&n.arguments.length&&ts.isStringLiteral(n.arguments[0])&&(n.expression.kind===ts.SyntaxKind.ImportKeyword||n.expression.getText(source)==='require'))importPath(n.arguments[0].text,line(n));
      if(ts.isJsxAttribute(n)&&n.name.getText(source)==='style'){
        const raw=n.initializer?.getText(source)||'';let e=n.initializer&&ts.isJsxExpression(n.initializer)?n.initializer.expression:undefined;
        while(e&&(ts.isAsExpression(e)||ts.isParenthesizedExpression(e)||ts.isSatisfiesExpression(e)))e=e.expression;
        const object=e&&ts.isObjectLiteralExpression(e);
        const variablesOnly=object&&e.properties.length>0&&e.properties.every(p=>ts.isPropertyAssignment(p)&&p.name&&p.name.getText(source).replace(/^["']|["']$/g,'').startsWith('--'));
        hit('inlineStyles',line(n),raw);if(object)m.inlineObjects++;if(!variablesOnly)m.inlineDirect++;
        details.inline.push({line:line(n),kind:variablesOnly?'css-variable-unverified':object?'direct-or-spread':'dynamic-unverified',expression:raw.slice(0,300)});
      }
      if(ts.isJsxAttribute(n)&&n.name.getText(source)==='className'){
        const raw=n.initializer?.getText(source)||'';
        const classes=raw.match(/[a-zA-Z_][\w-]*/g)||[];
        m.legacyClassReferences+=classes.filter(c=>oldPrefix.test(c)).length;
        if(n.initializer&&!ts.isStringLiteral(n.initializer))details.dynamicClasses.push({line:line(n),expression:raw.slice(0,300)});
      }
      if((ts.isJsxOpeningElement(n)||ts.isJsxSelfClosingElement(n))&&n.tagName.getText(source)==='style'){m.embeddedStyles++;m.embeddedBytes+=Buffer.byteLength(n.parent.getText(source));}
      if(ts.isTaggedTemplateExpression(n)&&/^(?:css|styled(?:\.[\w]+)?)$/.test(n.tag.getText(source))){m.embeddedStyles++;m.embeddedBytes+=Buffer.byteLength(n.getText(source));}
      ts.forEachChild(n,visit);
    };visit(source);if(component)m.componentFiles=1;
  }
  details.classes=sorted(details.classes);details.prefixes=sorted(details.classes.map(c=>c.split('-')[0]));details.elements=sorted(details.elements);details.imports=sorted(details.imports);details.tokenUses=sorted(details.tokenUses);
  return {metrics:m,details};
}
export function category(file) {
  const layout=file.match(/^src\/features\/storefront\/layouts\/(classico|segments|vitrine2)\//);if(layout)return 'public-'+layout[1];
  if(file.startsWith('src/features/storefront/'))return 'public-shared';
  if(file.startsWith('src/features/storefront-checkout/'))return 'checkout-shared';
  if(/^(?:tests|test|fixtures)\//.test(file))return 'fixtures';
  if(/^(?:src\/ui\/tokens\.css|src\/ui\/(?:reset|primitives|patterns|screens)\/)/.test(file))return 'new-system-pending';
  if(file.startsWith('src/')||file.startsWith('public/'))return 'production';
  if(file.startsWith('.agents/')||file==='AGENTS.md'||file==='docs/STATUS.md')return 'operational-instructions';
  if(/^(?:docs|design-system)\//.test(file))return 'historical-docs';
  if(file.startsWith('supabase/'))return 'functional-infrastructure';
  return 'support';
}
export function hash(body) {return createHash('sha256').update(body).digest('hex');}
export function inventory(entries,load,docActions={}) {
  const total=zero(),categories=Object.create(null),files=Object.create(null),classOwners=Object.create(null),tokenOwners=Object.create(null);
  for(const file of Object.keys(entries).sort()) {
    const entry=entries[file],cat=category(file);let measured={metrics:zero(),details:null};
    if(stylesheet.test(file)||code.test(file)) {
      if(entry.mode==='120000'||entry.type!=='blob')throw Error('Visual source is not a regular Git blob: '+file);
      measured=inspect(file,load(file));
    }
    const m=measured.metrics, d=measured.details;
    let classification=m.cssFiles?'legacy-css':m.componentFiles?'visual-component-review':m.otherStylesheets?'unapproved-stylesheet-format':'preserve';
    if(cat.startsWith('public-'))classification=m.cssFiles||m.componentFiles?'reserved-F8':classification;
    if(cat==='fixtures')classification='fixture-preserve';
    if(cat==='new-system-pending')classification='new-system-not-exempt';
    if(Object.hasOwn(docActions,file))classification=docActions[file];
    files[file]={blob:entry.blob,mode:entry.mode,category:cat,classification,metrics:m,...(d?{details:d}:{})};
    add(total,m);add(categories[cat]??=zero(),m);
    if(d){for(const c of d.classes)(classOwners[c]??=[]).push(file);for(const t of d.tokens)(tokenOwners[t.name]??=[]).push({file,line:t.line,value:t.value});}
  }
  for(const [file,record] of Object.entries(files))if(record.details){
    record.details.resolvedImports=[];
    for(const spec of record.details.imports){
      const clean=spec.split(/[?#]/)[0];
      const target=clean.startsWith('@/')?'src/'+clean.slice(2):clean.startsWith('.')?path.normalize(path.join(path.dirname(file),clean)):null;
      const resolved=target&&[target,...['.ts','.tsx','.js','.jsx','.css','/index.ts','/index.tsx'].map(ext=>target+ext)].find(f=>Object.hasOwn(files,f));
      record.details.resolvedImports.push({specifier:spec,target:resolved||null});
      if(resolved)(files[resolved].importers??=[]).push(file);
    }
  }
  const duplicates=Object.fromEntries(Object.entries(classOwners).filter(([,v])=>v.length>1).sort(([a],[b])=>a<b?-1:a>b?1:0));
  const repeatedTokens=Object.fromEntries(Object.entries(tokenOwners).filter(([,v])=>v.length>1).sort(([a],[b])=>a<b?-1:a>b?1:0));
  return {total,categories,files,duplicateClasses:duplicates,repeatedTokens};
}
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:128*1024*1024}).trimEnd();
export function gitInventory(ref,docActions={}) {
  if(!/^[a-f0-9]{40}$/.test(ref))throw Error('Expected exact Git SHA');
  const entries=Object.create(null);
  for(const record of git('ls-tree','-rz','--full-tree',ref).split('\0').filter(Boolean)) {
    const tab=record.indexOf('\t');const [mode,type,blob]=record.slice(0,tab).split(' ');entries[record.slice(tab+1)]={mode,type,blob};
  }
  const paths=Object.keys(entries).filter(f=>stylesheet.test(f)||code.test(f));
  const blobs=sorted(paths.map(f=>entries[f].blob));
  const output=execFileSync('git',['cat-file','--batch'],{input:blobs.join('\n')+'\n',maxBuffer:128*1024*1024});
  const cache=new Map();let offset=0;
  for(const oid of blobs){const nl=output.indexOf(10,offset),header=output.subarray(offset,nl).toString('ascii').split(' ');const size=Number(header[2]);if(header[0]!==oid||header[1]!=='blob'||!Number.isSafeInteger(size)||size<0)throw Error('Invalid Git blob '+oid);const start=nl+1;cache.set(oid,output.subarray(start,start+size).toString('utf8'));offset=start+size+1;}
  return inventory(entries,f=>cache.get(entries[f].blob),docActions);
}
