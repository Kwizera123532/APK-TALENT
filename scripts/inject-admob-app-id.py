#!/usr/bin/env python3
"""Inject the single-source AdMob App ID into Capacitor's generated Android project."""
import json
import xml.etree.ElementTree as ET
from pathlib import Path

config = json.loads(Path("admob.config.json").read_text(encoding="utf-8"))
app_id = str(config.get("android", {}).get("appId", "")).strip()
if not app_id or "~" not in app_id:
    raise SystemExit("admob.config.json must contain a valid Google AdMob App ID.")

android_ns = "http://schemas.android.com/apk/res/android"
ET.register_namespace("android", android_ns)

manifest_path = Path("android/app/src/main/AndroidManifest.xml")
tree = ET.parse(manifest_path)
root = tree.getroot()
application = root.find("application")
if application is None:
    raise SystemExit("AndroidManifest.xml has no <application> element.")

name_attr = "{" + android_ns + "}name"
value_attr = "{" + android_ns + "}value"
meta = next(
    (
        node for node in application.findall("meta-data")
        if node.get(name_attr) == "com.google.android.gms.ads.APPLICATION_ID"
    ),
    None,
)
if meta is None:
    meta = ET.SubElement(application, "meta-data")
meta.set(name_attr, "com.google.android.gms.ads.APPLICATION_ID")
meta.set(value_attr, "@string/admob_app_id")
tree.write(manifest_path, encoding="utf-8", xml_declaration=True)

values_dir = Path("android/app/src/main/res/values")
values_dir.mkdir(parents=True, exist_ok=True)
strings_path = values_dir / "strings.xml"
if strings_path.exists():
    strings_tree = ET.parse(strings_path)
    strings_root = strings_tree.getroot()
else:
    strings_root = ET.Element("resources")
    strings_tree = ET.ElementTree(strings_root)

app_id_string = next(
    (node for node in strings_root.findall("string") if node.get("name") == "admob_app_id"),
    None,
)
if app_id_string is None:
    app_id_string = ET.SubElement(strings_root, "string", {"name": "admob_app_id"})
app_id_string.text = app_id
strings_tree.write(strings_path, encoding="utf-8", xml_declaration=True)

print("AdMob App ID injected into generated AndroidManifest.xml.")
