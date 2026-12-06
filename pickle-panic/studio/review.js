const sections={
 lightingEvidence:[['hero-closeup-studio','Hero close-up · neutral studio'],['hero-closeup-golden','Hero close-up · golden hour'],['hero-closeup-indoor','Hero close-up · indoor overhead'],['hero-studio-desktop','Neutral studio · HDR reflections'],['hero-daylight','Outdoor daylight'],['hero-overcast','Overcast daylight'],['hero-golden','Golden-hour sunlight'],['hero-indoor','Indoor overhead lighting'],['hero-ssao','Optional screen-space ambient occlusion']],
 angleEvidence:[['hero-angle-0','Front view'],['hero-angle-1','Side view'],['hero-angle-2','Reverse view'],['hero-wireframe','Actual source-derived mesh topology']],
 damageEvidence:[['hero-integrity-75','75% · shallow abrasion and vertex-color bruising'],['hero-integrity-50','50% · deep cut and exposed flesh'],['hero-integrity-25','25% · missing section and seed cross section'],['hero-integrity-0','0% · five separate scanned-surface fragments']],
 objectEvidence:[['wooden_crate_01','Wooden crate · James Ray Cock'],['planter_pot_clay','Planter pot clay · Amal Kumar'],['metal_trash_can','Galvanized metal trash can · GurJas Studios'],['boulder_01','Boulder · Rico Cilliers'],['potted_plant_02','Potted plant · Rico Cilliers'],['contact-sheet','All six acquired models · consistent lighting; individual fit']],
 mobileEvidence:[['mobile-portrait','Chrome · portrait viewport'],['mobile-landscape','Chrome · landscape viewport'],['webkit-portrait','WebKit · portrait viewport'],['webkit-landscape','WebKit · landscape viewport'],['offline-mobile','Chrome · reload with network disabled']]
};
for(const [id,items] of Object.entries(sections))for(const [file,caption] of items){
 const figure=document.createElement('figure'),img=document.createElement('img'),label=document.createElement('figcaption');
 img.src=`evidence/${file}.png`;img.alt=caption;img.loading='lazy';label.textContent=caption;figure.append(img,label);document.getElementById(id).append(figure);
}
try{
 const chrome=await fetch('evidence/host-performance.json').then(r=>r.json());
 const webkit=await fetch('evidence/host-webkit.json').then(r=>r.json());
 for(const row of [...chrome.measurements,...webkit.rows]){
  const tr=document.createElement('tr');
  for(const value of [row.label,row.samples,row.fps.toFixed(1),row.p95FrameMS.toFixed(1)+' ms',row.drawingBuffer.join(' × ')]){const td=document.createElement('td');td.textContent=value;tr.append(td);}
  document.getElementById('performance').append(tr);
 }
 document.getElementById('measurementNote').textContent=`Chrome captures: ${chrome.capturedAt}. Host renderer reported: ${chrome.measurements[0].gpu}. These values describe this laboratory on this host; physical iPhone/iPad results and gameplay performance have not been measured.`;
}catch(error){document.getElementById('measurementNote').textContent='Measurement files are unavailable: '+error.message;}
