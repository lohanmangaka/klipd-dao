const {chromium} = require('playwright');
const {pathToFileURL} = require('node:url');
const path = require('node:path');

(async () => {
  const browser = await chromium.launch({args: ['--disable-dev-shm-usage']});
  try {
    const page = await browser.newPage({viewport:{width:794,height:1122}});
    await page.emulateMedia({media:'print'});
    await page.goto(pathToFileURL(path.join(__dirname,'../docs/index.html')).href);
    const sizes = await page.evaluate(async () => {
      await document.fonts.ready;
      if (!document.fonts.check('600 16px Inter')) throw Error('Inter missing');
      if ([...document.images].some(i=>!i.naturalWidth)) throw Error('Missing artwork');
      return [...document.querySelectorAll('section')].map(section=>{
        const story=section.querySelector('.story');
        const footer=section.querySelector('.folio');
        let size=17.5;
        const room=()=>footer.getBoundingClientRect().top - story.getBoundingClientRect().bottom;
        while(room()<16 && size>14) {
          size-=.25;
          section.style.setProperty('--font',size+'px');
        }
        if(room()<15) throw Error('Print overflow '+section.id);
        return {chapter:section.id, size, clearance:Math.round(room())};
      });
    });
    console.error(sizes);
    const buffer = await page.pdf({preferCSSPageSize:true,printBackground:true,
                                    displayHeaderFooter:false,tagged:true});
    await page.emulateMedia({media:'screen'});
    await page.setViewportSize({width:1200,height:630});
    await page.addStyleTag({content:`
      header{height:630px;overflow:hidden}
      .hero{padding:60px 0 0}
      .utilities,.begin{display:none}
      .print-only{display:block}
      .hero p{font-size:26px}
    `});
    await page.evaluate(()=>document.fonts.ready);
    await page.screenshot({path:path.join(__dirname,'../docs/art/banner.png')});
    process.stdout.write(buffer);
  } finally {
    await browser.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1});
