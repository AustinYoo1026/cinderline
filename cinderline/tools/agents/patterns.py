"""Measurements relative to the shoulder and eye lines, in metres and mm respectively."""
from pathlib import Path
import re
from surface import tint

# skin, hair, iris, trousers, leather, shoulder scale, added leg length (mm),
# jaw width, cheek width, chin length, nasal bridge, canthus, brow lift, mouth corner
# hair dressing, beard, headwear, coat cut, hem, collar, sleeve, boot
MEASURE={
 'pane':('bd7656','342327','709da0','20333b','74402d',.962,8,1.04,1,3,2,-1,4,2,'wave','stubble','shades','apron',.61,'low','roll','ankle'),
 'stoker':('8e4934','201717','96592b','483837','221f22',1.054,24,1.17,1.07,6,-6,-2,-4,-2,'crest','chops','band','vest',0,'low','roll','iron'),
 'tamp':('d09364','43241a','4d4526','393329','493021',.938,-43,.83,1.03,-9,-6,2,7,5,'plait','none','hard','bib',0,'wrap','puff','iron'),
 'tithe':('94563f','221721','a6833d','261d2d','492234',.917,40,.88,.96,-3,4,2,6,2,'knot','none','pin','tails',.58,'high','silk','high'),
 'glint':('d49e7d','ac592e','3c768a','30536b','326787',.946,-16,.84,1.01,-6,-4,1,-2,4,'bob','none','watch','cape',.69,'wrap','slick','high'),
 'ditto':('b87550','28233b','896135','282136','442744',.925,12,.94,.92,6,5,-1,8,7,'wave','pencil','half','vest',0,'lapel','silk','ankle'),
 'orrery':('6b4031','d7c9b5','b89459','1c2334','402e5e',.94,33,.89,.95,3,5,1,4,-1,'knot','none','stars','cape',.343,'high','silk','high'),
 'foreman':('bc8365','665145','554238','473f34','46311f',1.088,11,1.14,1.07,5,3,-1,-4,-4,'crop','whiskers','site','coat',.69,'lapel','puff','iron'),
 'sluice':('9b6345','273437','599d92','193136','30605e',1.116,-22,1.15,1.03,4,-2,-2,2,2,'crop','full','dock','bib',0,'wrap','wet','wader'),
 'busker':('ad6143','501f26','90a04e','332039','552348',.95,-6,.91,1.04,-6,-3,3,8,6,'curls','none','bow','tails',.42,'lapel','puff','ankle'),
 'tannin':('b57a55','8d877e','6d7f62','2f2a2b','5d3a26',1.105,6,1.16,1.09,5,5,-1,-4,1,'crop','full','none','apron',.46,'low','roll','iron'),
 'maul':('74412e','2b2221','bc8243','604234','352827',1.127,45,1.18,1.1,6,-8,-2,-4,-3,'crop','stubble','dust','braces',0,'low','roll','iron'),
 'lull':('bb785b','292236','775440','312b43','443e65',.917,-33,.82,.95,-7,-4,-1,3,-2,'knot','none','veil','cape',.756,'low','silk','soft'),
 'burrow':('c8804a','602f1b','46432b','483827','854423',.946,-47,1.08,.99,-2,2,-1,4,4,'crop','walrus','straw','braces',0,'wrap','roll','soft'),
 'breaker':('97614b','171c28','4e7376','232932','252734',1.003,18,.95,1.05,2,-2,1,-4,1,'crest','none','muffs','suit',0,'wrap','puff','high'),
 'bramble':('71402e','32231a','aa712f','293627','5a402b',1.019,-21,.91,1.06,-6,-5,2,5,3,'curls','none','leaf','coat',.641,'lapel','puff','high'),
 'fathom':('b48466','80776f','487799','252735','2b3652',1.048,26,1.06,.974,2,6,-2,-1,0,'crop','full','peak','coat',.721,'lapel','slick','wader'),
 'semaphore':('c78763','25222a','805239','342938','532632',.988,37,.94,.92,5,4,2,5,1,'plait','pencil','rail','long',.532,'high','silk','high'),
 'porter':('8d5034','241b19','694425','39212a','501e23',1.121,32,1.09,1.08,4,-3,1,3,2,'crop','walrus','porter','coat',.632,'high','silk','high'),
 'tumbler':('ce9e77','a69d88','547566','343332','56432a',1.042,-9,.953,1.01,-2,6,-1,5,-1,'bob','none','wide','long',.346,'wrap','silk','high'),
 'trawl':('b07952','373129','4b6045','353937','27373a',1.143,14,1.15,1.1,8,4,-1,-4,-3,'plait','full','rain','coat',.775,'wrap','wet','wader'),
 'tinker':('cd8c60','984e28','3c6767','423e39','74532d',1.015,-39,.918,1.08,-7,-4,2,7,6,'curls','none','optics','bib',0,'low','puff','iron'),
 'balm':('75422e','241e1b','613e28','3e5651','29524b',1.044,-12,.9,1.07,-3,-7,1,1,3,'plait','none','wrap','coat',.559,'lapel','slick','soft'),
 'bailiff':('b27c5a','605959','70807e','202229','303b49',1.17,46,1.2,1.09,9,3,-2,-3,-4,'crop','chops','court','long',.435,'high','guard','iron'),
 'farrier':('694430','8e3821','98724b','433932','67432d',1.136,21,1.07,1.11,2,-5,1,-2,1,'knot','whiskers','band','apron',.531,'low','roll','iron'),
}
def crew():
    data=Path(__file__).parents[2].joinpath('shared/src/crew.ts').read_text()
    for who,role,c,a,g in re.findall(r'id: "(\w+)", name: "\w+", role: "(\w+)".*?\n    look: look\("#(\w+)", "#(\w+)", "#(\w+)"',data):
        assert who in MEASURE, 'Missing measurements for '+who
        skin,hair,eye,pants,leather,w,*_=MEASURE[who]
        lip=''.join('%02x'%round(int(skin[i:i+2],16)*f) for i,f in [(0,.89),(2,.67),(4,.78)])
        yield who,(c,a,g,tint(a,1.18),leather,pants,skin,lip,hair,eye,w),role

WARDENS={who for who,_,role in crew() if role=='warden'}
