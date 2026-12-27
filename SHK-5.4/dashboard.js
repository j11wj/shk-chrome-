(()=>{
 const main=document.querySelector('main'),header=document.querySelector('body>header');
 let frame;
 function schedule(){
  cancelAnimationFrame(frame);
  frame=requestAnimationFrame(()=>{
   main.style.removeProperty('zoom');
   if(innerWidth<850)return;
   const available=document.documentElement.clientHeight-main.getBoundingClientRect().top-window.scrollY-2;
   if(available<=0)return;
   let zoom=1;
   for(let i=0;i<4;i++){
    const height=main.getBoundingClientRect().height;
    if(height<=available||zoom<=0.78)break;
    zoom=Math.max(.78,Math.floor(zoom*available/height*100)/100);
    main.style.zoom=String(zoom)
   }
  })
 }
 const watch=new MutationObserver(schedule);
 watch.observe(main,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['hidden','class']});
 new ResizeObserver(schedule).observe(header);
 window.addEventListener('resize',schedule);
 document.fonts.ready.then(schedule);
 schedule()
})();
