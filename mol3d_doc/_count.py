import re, io, sys
p = r"E:\专业导论task\mol3d\data\molecules.js"
s = io.open(p, encoding="utf-8").read()
print("cids", len(re.findall(r'"cid"', s)))
print("formulas", re.findall(r'^ "([^"]+)":', s, re.M))
print("zh", len(re.findall(r'"zh"', s)))
