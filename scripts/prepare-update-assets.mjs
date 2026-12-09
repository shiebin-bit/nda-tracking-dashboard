import {createReadStream} from 'node:fs';
import {readFile,writeFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const {load}=createRequire(import.meta.url)('js-yaml');

async function hashFile(file,algorithm,encoding){
  const hash=createHash(algorithm);
  for await(const chunk of createReadStream(file))hash.update(chunk);
  return hash.digest(encoding);
}

// Only verified assets for this exact version are returned for publication.
export async function prepareUpdateAssets(directory,version){
  if(!/^\d+\.\d+\.\d+(?:-[a-z][a-z0-9-]*(?:\.[a-z0-9-]+)*)?$/.test(version))throw new Error('Unsupported release version.');
  const name=`NDA-Tracker-Setup-${version}-x64.exe`;
  const installer=join(directory,name);
  const blockmap=`${name}.blockmap`;
  const [installerStat,blockStat]=await Promise.all([stat(installer),stat(join(directory,blockmap))]);
  if(!installerStat.isFile()||!installerStat.size||!blockStat.isFile()||!blockStat.size)throw new Error('Installer and blockmap must be nonempty files.');
  const metadataText=await readFile(join(directory,'latest.yml'),'utf8');
  const metadata=load(metadataText);
  const digest=await hashFile(installer,'sha512','base64');
  if(metadata?.version!==version||metadata.path!==name||metadata.sha512!==digest||!Array.isArray(metadata.files)||metadata.files.length!==1||metadata.files[0].url!==name||metadata.files[0].sha512!==digest||metadata.files[0].size!==installerStat.size){
    throw new Error('Update metadata does not match the installer version, path, size and SHA-512.');
  }
  const assets=[name,blockmap,'latest.yml'];
  const channel=version.split('-')[1]?.split('.')[0];
  if(channel){
    // GitHub's beta clients request beta.yml; stable clients request latest.yml.
    // Prerelease flags on the GitHub release keep stable clients off betas.
    await writeFile(join(directory,`${channel}.yml`),metadataText);
    assets.push(`${channel}.yml`);
  }
  const sums=[];
  for(const asset of assets)sums.push(`${await hashFile(join(directory,asset),'sha256','hex')}  ${asset}`);
  await writeFile(`${installer}.sha256`,`${sums[0]}\n`);
  await writeFile(join(directory,'SHA256SUMS.txt'),`${sums.join('\n')}\n`);
  return [...assets,`${name}.sha256`,'SHA256SUMS.txt'];
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const {version}=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
  const assets=await prepareUpdateAssets(resolve('release'),version);
  console.log(`Verified update assets:\n${assets.join('\n')}`);
}
