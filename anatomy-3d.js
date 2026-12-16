// Visualizador 3D de anatomia — Open Anatomy 3D (CC BY 4.0).
// Modelo ilustrativo: o destaque representa estímulo registrado no treino, não hipertrofia medida.
const THREE_URL='https://esm.sh/three@0.170.0';
const [THREE, {GLTFLoader}, {MeshoptDecoder}, {OrbitControls}] = await Promise.all([
  import(THREE_URL),
  import('https://esm.sh/three@0.170.0/examples/jsm/loaders/GLTFLoader.js?external=three'),
  import('https://esm.sh/three@0.170.0/examples/jsm/libs/meshopt_decoder.module.js?external=three'),
  import('https://esm.sh/three@0.170.0/examples/jsm/controls/OrbitControls.js?external=three')
]);
const MODEL_BASE='https://cdn.jsdelivr.net/npm/open-anatomy-3d@0.1.0/models/anatomy-';
const ATTRIBUTION='Anatomy: BodyParts3D © The Database Center for Life Science (CC BY 4.0); female organs: Human Reference Atlas 3D Reference Organs, HuBMAP (CC BY 4.0); female body: MakeHuman (CC0). Modified by open-anatomy-3d (https://github.com/MervinR07/open-anatomy-3d), CC BY 4.0. Licence: https://creativecommons.org/licenses/by/4.0/';
const muscleNames={
 chest:'Peitoral',back:'Costas',shoulders:'Ombros',arms:'Braços',abs:'Abdômen',
 glutes:'Glúteos',quads:'Quadríceps',hamstrings:'Posterior da coxa',calves:'Panturrilhas',adductors:'Adutores'
};
function normalize(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()}
function targets(name){
 const s=normalize(name),out=[];
 if(/supino|crucifixo|peck|chest press|flexao de braco/.test(s))out.push('chest');
 if(/remada|puxada|pulldown|barra fixa|dorsal|costas/.test(s))out.push('back');
 if(/desenvolvimento|elevacao lateral|elevacao frontal|ombro/.test(s))out.push('shoulders');
 if(/rosca|biceps|curl|triceps|testa|corda/.test(s))out.push('arms');
 if(/abdominal|prancha|crunch|infra|supra|obliquo/.test(s))out.push('abs');
 if(/agachamento|leg press|extensora|passada|avanco|squat/.test(s))out.push('quads');
 if(/stiff|flexora|mesa flexora|levantamento terra|deadlift/.test(s))out.push('hamstrings');
 if(/glute|elevacao pelvica|hip thrust|coice|kickback|abdutora|abducao|glute bridge/.test(s))out.push('glutes');
 if(/panturrilha|gemeos|calf/.test(s))out.push('calves');
 if(/adutora|adutor|aducao/.test(s))out.push('adductors');
 return [...new Set(out)];
}
const meshKeys={
 chest:['chest_muscles_l','chest_muscles_r'],
 back:['back_muscles_l','back_muscles_r','trapezius_l','trapezius_r'],
 shoulders:['deltoid_l','deltoid_r','shoulder_muscles_l','shoulder_muscles_r','rotator_cuff_l','rotator_cuff_r'],
 arms:['upper_arm_muscles_l','upper_arm_muscles_r','forearm_muscles_l','forearm_muscles_r'],
 abs:['abdominal_muscles'],
 glutes:['gluteal_l','gluteal_r'],
 quads:['quadriceps_l','quadriceps_r'],
 hamstrings:['hamstrings_l','hamstrings_r'],
 calves:['calf_l','calf_r'],
 adductors:['adductors_l','adductors_r']
};
const states=new WeakMap();
function disposeState(state){
 state.resize?.disconnect();
 state.renderer?.setAnimationLoop(null);
 state.controls?.dispose();
 state.renderer?.dispose();
}
function createControls(host,sex){
 return '<div class="ma3d-toolbar"><div class="ma3d-sex" role="group" aria-label="Modelo corporal"><button type="button" data-sex="female" '+(sex==='female'?'aria-pressed="true"':'')+'>Feminino</button><button type="button" data-sex="male" '+(sex==='male'?'aria-pressed="true"':'')+'>Masculino</button></div><div class="ma3d-views"><button type="button" data-view="front" aria-pressed="true">Frente</button><button type="button" data-view="back">Costas</button><button type="button" data-view="reset">Centralizar</button></div></div><div class="ma3d-stage"><div class="ma3d-loading">Carregando modelo anatômico 3D…</div><div class="ma3d-info" aria-live="polite">Toque em um músculo para identificá-lo. Arraste para girar e use pinça para aproximar.</div></div><div class="ma3d-legend"><span><i class="ma3d-dot ma3d-low"></i>Menor estímulo</span><span><i class="ma3d-dot ma3d-mid"></i>Estímulo intermediário</span><span><i class="ma3d-dot ma3d-high"></i>Maior estímulo</span></div><p class="ma3d-disclaimer">O mapa mostra músculos associados aos exercícios registrados nos últimos 28 dias. Não mede crescimento muscular nem substitui medidas corporais.</p><small class="ma3d-credit">'+ATTRIBUTION+'</small>';
}
function activityCounts(exercises){
 const counts={};for(const ex of exercises||[])for(const group of targets(ex.exercise_name||ex.name))counts[group]=(counts[group]||0)+1;
 return counts;
}
function colorFor(value,max){
 if(!value)return new THREE.Color('#cbd2ce');
 const t=Math.min(1,value/max);
 return new THREE.Color('#b9e8ce').lerp(new THREE.Color('#e16b3d'),t);
}
function applyHighlights(state,exercises){
 const counts=activityCounts(exercises),max=Math.max(1,...Object.values(counts));
 state.counts=counts;
 for(const [group,keys] of Object.entries(meshKeys)){
  const count=counts[group]||0;
  for(const key of keys){
   const object=state.root?.getObjectByName(key);if(!object)continue;
   object.traverse(node=>{
    if(!node.isMesh)return;
    if(!node.userData.maOriginalMaterial)node.userData.maOriginalMaterial=node.material;
    const original=node.userData.maOriginalMaterial;
    if(Array.isArray(original)){
     node.material=original.map(m=>{const clone=m.clone();clone.color.copy(colorFor(count,max));if(clone.emissive)clone.emissive.set(count?'#46251c':'#000000');return clone});
    }else{
     const clone=original.clone();clone.color.copy(colorFor(count,max));if(clone.emissive)clone.emissive.set(count?'#46251c':'#000000');node.material=clone;
    }
   });
  }
 }
 const summary=Object.entries(counts).sort((a,b)=>b[1]-a[1]).map(([k,v])=>muscleNames[k]+': '+v).join(' · ');
 state.host.querySelector('.ma3d-info').textContent=summary?'Exercícios registrados: '+summary+'. Toque em uma região para identificá-la.':'Ainda não há séries concluídas suficientes para destacar os músculos.';
}
async function loadModel(state,sex){
 state.loading.textContent='Carregando modelo '+(sex==='female'?'feminino':'masculino')+'…';
 const loader=new GLTFLoader();loader.setMeshoptDecoder(MeshoptDecoder);
 const gltf=await loader.loadAsync(MODEL_BASE+sex+'.glb');
 if(state.disposed)return;
 if(state.root)state.scene.remove(state.root);
 state.root=gltf.scene;
 state.root.traverse(node=>{if(node.isMesh){node.castShadow=false;node.receiveShadow=false}});
 const skin=state.root.getObjectByName('skin');if(skin)skin.visible=false;
 const muscles=state.root.getObjectByName('muscles');if(muscles)muscles.visible=true;
 for(const layer of ['skeleton','organs','vessels','nerves','joints']){const group=state.root.getObjectByName(layer);if(group)group.visible=false}
 state.scene.add(state.root);state.sex=sex;state.loading.style.display='none';
 applyHighlights(state,state.exercises||[]);
}
function build(host,exercises,sex){
 const previous=states.get(host);if(previous)disposeState(previous);
 host.innerHTML=createControls(host,sex);
 const stage=host.querySelector('.ma3d-stage'),loading=host.querySelector('.ma3d-loading');
 const scene=new THREE.Scene();
 const camera=new THREE.PerspectiveCamera(32,1,.05,50);camera.position.set(0,1.02,3.65);camera.lookAt(0,.92,0);
 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'low-power'});
 renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.7));renderer.setSize(stage.clientWidth,stage.clientHeight);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.setClearColor(0x000000,0);
 stage.insertBefore(renderer.domElement,stage.querySelector('.ma3d-info'));
 const hemi=new THREE.HemisphereLight(0xffffff,0x9aa69f,2.0);scene.add(hemi);
 const key=new THREE.DirectionalLight(0xffffff,2.2);key.position.set(2,3,4);scene.add(key);
 const fill=new THREE.DirectionalLight(0xffffff,1.2);fill.position.set(-3,1,-3);scene.add(fill);
 const controls=new OrbitControls(camera,renderer.domElement);controls.target.set(0,.92,0);controls.enableDamping=true;controls.dampingFactor=.075;controls.minDistance=1.7;controls.maxDistance=6;controls.maxPolarAngle=Math.PI*.88;controls.minPolarAngle=Math.PI*.12;controls.update();
 const state={host,scene,camera,renderer,controls,loading,root:null,sex,exercises,disposed:false,selected:null};
 states.set(host,state);
 state.resize=new ResizeObserver(()=>{const w=Math.max(1,stage.clientWidth),h=Math.max(250,stage.clientHeight);camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h)});
 state.resize.observe(stage);
 const raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2();
 renderer.domElement.addEventListener('pointerup',event=>{
  if(!state.root)return;const rect=renderer.domElement.getBoundingClientRect();pointer.x=((event.clientX-rect.left)/rect.width)*2-1;pointer.y=-((event.clientY-rect.top)/rect.height)*2+1;raycaster.setFromCamera(pointer,camera);
  const hits=raycaster.intersectObject(state.root,true);const hit=hits.find(h=>h.object.isMesh);if(!hit)return;
  let node=hit.object;while(node&&node.parent!==state.root&&node.parent)node=node.parent;
  const key=node?.name||hit.object.name;const known=Object.entries(meshKeys).find(([,keys])=>keys.includes(key));
  const title=known?muscleNames[known[0]]:key.replace(/_/g,' ');
  host.querySelector('.ma3d-info').textContent=title+(known&&state.counts?.[known[0]]?' · '+state.counts[known[0]]+' exercício(s) registrado(s)':' · sem estímulo registrado no período');
 });
 renderer.setAnimationLoop(()=>{controls.update();renderer.render(scene,camera)});
 host.querySelectorAll('[data-sex]').forEach(button=>button.addEventListener('click',async()=>{
  if(button.dataset.sex===state.sex)return;
  host.querySelectorAll('[data-sex]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
  state.loading.style.display='block';try{await loadModel(state,button.dataset.sex)}catch(error){state.loading.textContent='Não foi possível carregar o modelo. Verifique sua conexão e tente novamente.';console.error('Modelo anatômico 3D:',error)}
 }));
 host.querySelectorAll('[data-view]').forEach(button=>button.addEventListener('click',()=>{
  host.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
  const view=button.dataset.view;if(view==='reset'){camera.position.set(0,1.02,3.65);controls.target.set(0,.92,0)}else camera.position.set(0,1.02,view==='front'?3.65:-3.65);
  camera.lookAt(0,.92,0);controls.update();
 }));
 loadModel(state,sex).catch(error=>{loading.textContent='O modelo 3D não carregou. Verifique a conexão e tente novamente.';console.error('Modelo anatômico 3D:',error)});
}
function render(host,exercises,sex){
 if(!host)return;
 const current=states.get(host),nextSex=sex==='female'?'female':'male';
 if(current&&current.sex===nextSex&&current.renderer?.domElement?.isConnected){current.exercises=exercises||[];applyHighlights(current,current.exercises);return}
 build(host,exercises||[],nextSex);
}
window.MAAnatomy3D={render,attribution:ATTRIBUTION};
window.dispatchEvent(new CustomEvent('ma:anatomy3d-ready'));
