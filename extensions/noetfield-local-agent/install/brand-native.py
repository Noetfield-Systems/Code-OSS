"""Apply upstream gulp-electron macOS rename mapping to our separate full native copy."""
import json,plistlib,sys
from pathlib import Path
root=Path(sys.argv[1]).resolve()
assert root.name=='Noetfield Code - OSS Native.app' and 'Noetfield Code - OSS v0.4.app' in root.parts
contents=root/'Contents'
old='Code - OSS'; brand='Noetfield Code - OSS v0.4'; bundle='com.noetfield.codeoss.local.v04'
p=contents/'Info.plist';d=plistlib.loads(p.read_bytes())
oldexec=d['CFBundleExecutable']
if oldexec!=brand:
 assert oldexec==old
 (contents/'MacOS'/oldexec).rename(contents/'MacOS'/brand)
d.update(CFBundleName=brand,CFBundleDisplayName=brand,CFBundleIdentifier=bundle,CFBundleExecutable=brand,CFBundleShortVersionString='0.4.0')
icon=contents/'Resources'/(old+'.icns')
if icon.exists():icon.rename(contents/'Resources'/(brand+'.icns'))
d['CFBundleIconFile']=brand+'.icns';d['CFBundleIconName']=brand
for t in d.get('CFBundleURLTypes',[]):
 if 'CFBundleURLSchemes' in t:t['CFBundleURLSchemes']=['noetfield-code-oss-local-v04']
p.write_bytes(plistlib.dumps(d))
for oldhelper in sorted((contents/'Frameworks').glob(old+' Helper*.app')):
 oldname=oldhelper.stem;newname=oldname.replace(old,brand,1)
 info=oldhelper/'Contents/Info.plist';v=plistlib.loads(info.read_bytes())
 binary=oldhelper/'Contents/MacOS'/oldname
 assert binary.is_file()
 binary.rename(binary.with_name(newname));v['CFBundleName']=newname;v['CFBundleIdentifier']=bundle+'.helper'
 if 'CFBundleExecutable' in v:v['CFBundleExecutable']=newname
 if 'CFBundleDisplayName' in v:v['CFBundleDisplayName']=newname
 info.write_bytes(plistlib.dumps(v));oldhelper.rename(oldhelper.with_name(newname+'.app'))
p=contents/'Resources/app/product.json';v=json.loads(p.read_text())
v.update(nameShort=brand,nameLong=brand,applicationName='noetfield-code-oss-local-v04',dataFolderName='.noetfield-code-oss-local-v04',sharedDataFolderName='.noetfield-code-oss-local-v04-shared',serverDataFolderName='.noetfield-code-oss-local-v04-server',darwinBundleIdentifier=bundle,urlProtocol='noetfield-code-oss-local-v04')
p.write_text(json.dumps(v,indent=2)+'\n')
# Preserve upstream CLI in nested native bundle: resolve nearest inner app, not outer launcher.
p=contents/'Resources/app/bin/code';text=p.read_text()
text=text.replace('echo "${SOURCE_DIR%%${SOURCE_DIR#*.app}}"','(cd "$SOURCE_DIR/../../../.." && pwd)').replace('/MacOS/Code - OSS"','/MacOS/Noetfield Code - OSS v0.4"')
p.write_text(text)
print('Branded unique app and helper identity:',bundle,'name:',brand)
