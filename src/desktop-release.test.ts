import {describe,it,expect} from 'vitest';
import {mkdtemp,writeFile,readFile,rm,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';

const {prepareUpdateAssets}=await import(pathToFileURL(resolve('scripts/prepare-update-assets.mjs')).href) as {prepareUpdateAssets:(directory:string,version:string)=>Promise<string[]>};

async function fixture(version:string,run:(directory:string,name:string)=>Promise<void>){
  const directory=await mkdtemp(join(tmpdir(),'nda-update-assets-'));
  const name=`NDA-Tracker-Setup-${version}-x64.exe`;
  const bytes=Buffer.from('synthetic installer bytes');const hash=createHash('sha512').update(bytes).digest('base64');
  try{
    await writeFile(join(directory,name),bytes);await writeFile(join(directory,`${name}.blockmap`),'synthetic map');
    await writeFile(join(directory,'latest.yml'),`version: ${version}\nfiles:\n  - url: ${name}\n    sha512: ${hash}\n    size: ${bytes.length}\npath: ${name}\nsha512: ${hash}\n`);
    await run(directory,name);
  }finally{await rm(directory,{recursive:true,force:true});}
}

describe('desktop release update assets',()=>{
  it('publishes matching beta/stable metadata and complete checksum manifests',async()=>fixture('0.2.0-beta.6',async(directory,name)=>{
    const assets=await prepareUpdateAssets(directory,'0.2.0-beta.6');
    expect(assets).toEqual([name,`${name}.blockmap`,'latest.yml','beta.yml',`${name}.sha256`,'SHA256SUMS.txt']);
    expect(await readFile(join(directory,'beta.yml'),'utf8')).toBe(await readFile(join(directory,'latest.yml'),'utf8'));
    const sums=await readFile(join(directory,'SHA256SUMS.txt'),'utf8');
    for(const asset of assets.slice(0,4))expect(sums).toContain(`${createHash('sha256').update(await readFile(join(directory,asset))).digest('hex')}  ${asset}\n`);
  }));
  it('does not publish a beta manifest for a stable release',async()=>fixture('0.2.0',async directory=>{
    expect(await prepareUpdateAssets(directory,'0.2.0')).not.toContain('beta.yml');
  }));
  it('rejects modified installer bytes before writing channel metadata',async()=>fixture('0.2.0-beta.6',async(directory,name)=>{
    await writeFile(join(directory,name),'tampered');
    await expect(prepareUpdateAssets(directory,'0.2.0-beta.6')).rejects.toThrow('does not match');
    await expect(access(join(directory,'beta.yml'))).rejects.toThrow();
  }));
  it.each(['version','path','size','sha512'])('rejects metadata with the wrong %s',async key=>fixture('0.2.0-beta.6',async directory=>{
    const file=join(directory,'latest.yml');let text=await readFile(file,'utf8');
    text=text.replace(new RegExp(`(^|\\n)(\\s*)${key}: [^\\n]+`,'g'),`$1$2${key}: incorrect`);await writeFile(file,text);
    await expect(prepareUpdateAssets(directory,'0.2.0-beta.6')).rejects.toThrow();
  }));
});
