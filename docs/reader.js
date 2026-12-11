const links = Array.from(document.querySelectorAll('nav a[href^="#"]'));
const sections = Array.from(document.querySelectorAll('main section'));
const dialog = document.querySelector('dialog');
function highlight() {
  const current = sections.filter(s=>s.getBoundingClientRect().top<window.innerHeight*0.32).pop();
  for (const link of links) {
    if (current && link.hash==='#'+current.id) link.setAttribute('aria-current','location');
    else link.removeAttribute('aria-current');
  }
}
highlight();
window.addEventListener('scroll',highlight,{passive:true});
window.addEventListener('resize',highlight);
for (const b of document.querySelectorAll('.expand')) {
  b.addEventListener('click',()=>{
    dialog.querySelector('span').textContent=b.previousElementSibling.textContent;
    dialog.querySelector('.zoom').replaceChildren(b.querySelector('svg').cloneNode(true));
    dialog.showModal();
    dialog.querySelector('.zoom').scrollLeft=0;
  });
}
dialog.querySelector('button').addEventListener('click',()=>dialog.close());
dialog.addEventListener('click', e=>{if(e.target===dialog)dialog.close()});
dialog.addEventListener('close',()=>dialog.querySelector('.zoom').replaceChildren());
