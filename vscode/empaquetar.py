#!/usr/bin/env python3
"""Arma panel-360-<versión>.vsix sin instalar vsce: un .vsix es un zip con un manifiesto y la carpeta extension/."""
import glob, json, os, shutil, zipfile
from xml.sax.saxutils import escape

here = os.path.dirname(os.path.abspath(__file__))
pkg = json.load(open(os.path.join(here, "package.json")))
# panel.py va dentro de la extensión: se copia desde la raíz del repo en cada empaquetado
os.makedirs(os.path.join(here, "server"), exist_ok=True)
shutil.copyfile(os.path.join(here, "..", "panel.py"), os.path.join(here, "server", "panel.py"))
# Los archivos salen del campo "files" de package.json (el mismo que usa vsce al publicar)
files = sorted({os.path.relpath(f, here) for pat in ["package.json", *pkg["files"]]
                for f in glob.glob(os.path.join(here, pat), recursive=True) if os.path.isfile(f)})
out = os.path.join(here, f"{pkg['name']}-{pkg['version']}.vsix")

manifest = f"""<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011" xmlns:d="http://schemas.microsoft.com/developer/vsx-schema-design/2011">
  <Metadata>
    <Identity Language="en-US" Id="{pkg['name']}" Version="{pkg['version']}" Publisher="{pkg['publisher']}"/>
    <DisplayName>{escape(pkg['displayName'])}</DisplayName>
    <Description xml:space="preserve">{escape(pkg['description'])}</Description>
    <Categories>{",".join(pkg["categories"])}</Categories>
    <Properties>
      <Property Id="Microsoft.VisualStudio.Code.Engine" Value="{pkg['engines']['vscode']}"/>
      <Property Id="Microsoft.VisualStudio.Code.ExtensionKind" Value="workspace"/>
    </Properties>
  </Metadata>
  <Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation>
  <Dependencies/>
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/>
    <Asset Type="Microsoft.VisualStudio.Services.Icons.Default" Path="extension/media/icon.png" Addressable="true"/>
    <Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true"/>
  </Assets>
</PackageManifest>
"""
types = """<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension=".json" ContentType="application/json"/><Default Extension=".js" ContentType="application/javascript"/>
<Default Extension=".css" ContentType="text/css"/><Default Extension=".svg" ContentType="image/svg+xml"/>
<Default Extension=".md" ContentType="text/markdown"/><Default Extension=".py" ContentType="text/x-python"/><Default Extension="" ContentType="text/plain"/><Default Extension=".txt" ContentType="text/plain"/><Default Extension=".png" ContentType="image/png"/><Default Extension=".vsixmanifest" ContentType="text/xml"/>
</Types>
"""
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    z.writestr("extension.vsixmanifest", manifest)
    z.writestr("[Content_Types].xml", types)
    for f in files: z.write(os.path.join(here, f), "extension/" + f)
print(out)
