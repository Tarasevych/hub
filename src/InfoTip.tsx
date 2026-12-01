// Kleine (?) naast een titel met uitleg in een eigen popover (geen native title-attribuut).
// Desktop: verschijnt bij hover of toetsenbordfocus. Mobiel: tikken opent/sluit. Esc of tikken ernaast sluit.
// De popover staat position:fixed (berekend uit de knop), zodat overflow:hidden van de kaarten hem niet afknipt.
// Toegankelijk: de knop heeft een aria-label, aria-expanded en aria-describedby → de tekst (role=tooltip).
// DOMEIN-001 (30.11.2026), deel 4.10: optionele «kaart» — rijke uitleg met titel, stappen en verwijzingen. Opent alleen door
// tikken/klikken (niet bij hover), staat als role=dialog in document.body (portaal), sluit met ×, Esc of tikken ernaast en
// geeft de focus terug aan de knop. Smal scherm (≤700 px): onderblad met donkere achtergrond. Zonder `kaart` blijft alles als voorheen.
// Inhoud kan de kaart sluiten via useInfoTipSluit() (bijv. een verwijzing «ga naar het veld»).
import {createContext,useCallback,useContext,useEffect,useId,useLayoutEffect,useRef,useState,type CSSProperties,type ReactNode} from 'react';
import {createPortal} from 'react-dom';

import HulpTeken from './hulp/HulpTeken';
import './hulp/hulp-knop.css';

type Props={label:string;children:ReactNode;className?:string;
  /** Rijke kaart met deze titel (dialog, ×, onderblad op de telefoon). · Багата картка з цим заголовком. */
  kaart?:string;
  /** Sluittekst voor de knop × (taal van de pagina). · Підпис кнопки ×. */
  sluitLabel?:string};

const SluitContext=createContext<()=>void>(()=>{});
/** Sluit de geopende kaart (voor verwijzingen in de inhoud). · Закрити відкриту картку. */
export const useInfoTipSluit=()=>useContext(SluitContext);
const smalScherm=()=>typeof window!=='undefined'&&typeof window.matchMedia==='function'&&window.matchMedia('(max-width: 700px)').matches;

export function InfoTip(p:Props){
  return p.kaart?<InfoKaart {...p} kaart={p.kaart}/>:<InfoTipKort {...p}/>;
}

function InfoTipKort({label,children,className}:Props){
  const id=useId();
  const[open,setOpen]=useState(false);
  const[vast,setVast]=useState(false);// geopend door tik/klik: blijft staan tot opnieuw tikken, Esc of klik ernaast
  const wortel=useRef<HTMLSpanElement>(null);
  const knop=useRef<HTMLButtonElement>(null);
  const tekst=useRef<HTMLSpanElement>(null);
  const[plek,setPlek]=useState<CSSProperties>({});
  useLayoutEffect(()=>{
    if(!open)return;
    // ID-03: nooit buiten beeld — onder de knop als er plaats is, anders erboven; nooit hoger dan de ruimte (dan scrolt de tekst).
    const zet=()=>{
      const r=knop.current?.getBoundingClientRect();if(!r)return;
      const breed=Math.min(320,window.innerWidth-16);
      const left=Math.max(8,Math.min(r.left+r.width/2-breed/2,window.innerWidth-breed-8));
      const hoog=tekst.current?.offsetHeight||0;
      const onder=window.innerHeight-r.bottom-8,boven=r.top-8;
      const erboven=hoog>0&&hoog>onder&&boven>onder;
      const maxH=Math.max(80,(erboven?boven:onder)-8);
      setPlek(erboven?{bottom:Math.round(window.innerHeight-r.top+8),left:Math.round(left),maxWidth:breed,maxHeight:maxH,overflowY:'auto'}:{top:Math.round(r.bottom+8),left:Math.round(left),maxWidth:breed,maxHeight:maxH,overflowY:'auto'});
    };
    zet();
    const raf=window.requestAnimationFrame(zet);// na de eerste opmaak is de hoogte bekend → eventueel erboven
    window.addEventListener('scroll',zet,true);window.addEventListener('resize',zet);
    return()=>{window.cancelAnimationFrame(raf);window.removeEventListener('scroll',zet,true);window.removeEventListener('resize',zet);};
  },[open]);
  useEffect(()=>{
    if(!open)return;
    const esc=(e:KeyboardEvent)=>{if(e.key==='Escape'){setOpen(false);setVast(false);}};
    const buiten=(e:PointerEvent)=>{if(wortel.current&&!wortel.current.contains(e.target as Node)){setOpen(false);setVast(false);}};
    document.addEventListener('keydown',esc);document.addEventListener('pointerdown',buiten);
    return()=>{document.removeEventListener('keydown',esc);document.removeEventListener('pointerdown',buiten);};
  },[open]);
  return <span ref={wortel} className={`info-tip${className?` ${className}`:''}`} data-open={open||undefined}
    onMouseEnter={()=>setOpen(true)} onMouseLeave={()=>{if(!vast)setOpen(false);}}>
    <button ref={knop} type='button' className='info-tip-knop' aria-label={label} aria-expanded={open} aria-describedby={id}
      onFocus={()=>setOpen(true)} onBlur={()=>{if(!vast)setOpen(false);}}
      onClick={()=>{const n=!vast;setVast(n);setOpen(n);}}><HulpTeken/></button>
    <span id={id} ref={tekst} role='tooltip' className='info-tip-tekst' style={plek} hidden={!open}>{children}</span>
  </span>;
}

function InfoKaart({label,children,className,kaart,sluitLabel}:Props&{kaart:string}){
  const id=useId();
  const[open,setOpen]=useState(false);
  const[blad,setBlad]=useState(false);
  const wortel=useRef<HTMLSpanElement>(null);
  const knop=useRef<HTMLButtonElement>(null);
  const venster=useRef<HTMLDivElement>(null);
  const[plek,setPlek]=useState<CSSProperties>({});
  const sluit=useCallback((terug=true)=>{setOpen(false);if(terug)window.requestAnimationFrame(()=>knop.current?.focus());},[]);
  useLayoutEffect(()=>{
    if(!open)return;
    const zet=()=>{
      const smal=smalScherm();setBlad(smal);
      if(smal){setPlek({});return;}
      const r=knop.current?.getBoundingClientRect();if(!r)return;
      const breed=Math.min(380,window.innerWidth-24);
      const left=Math.max(12,Math.min(r.left+r.width/2-breed/2,window.innerWidth-breed-12));
      const hoog=venster.current?.offsetHeight||0;
      const onder=window.innerHeight-r.bottom-12,boven=r.top-12;
      const erboven=hoog>0&&hoog>onder&&boven>onder;
      const maxH=Math.max(160,(erboven?boven:onder)-8);
      setPlek(erboven?{bottom:Math.round(window.innerHeight-r.top+8),left:Math.round(left),width:breed,maxHeight:maxH}:{top:Math.round(r.bottom+8),left:Math.round(left),width:breed,maxHeight:maxH});
    };
    zet();
    const raf=window.requestAnimationFrame(zet);
    window.addEventListener('resize',zet);window.addEventListener('scroll',zet,true);
    venster.current?.querySelector<HTMLElement>('.info-kaart-sluit')?.focus({preventScroll:true});
    return()=>{window.cancelAnimationFrame(raf);window.removeEventListener('resize',zet);window.removeEventListener('scroll',zet,true);};
  },[open]);
  useEffect(()=>{
    if(!open)return;
    const esc=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();sluit();}};
    const buiten=(e:PointerEvent)=>{const d=e.target as Node;if(!wortel.current?.contains(d)&&!venster.current?.contains(d))sluit(false);};
    document.addEventListener('keydown',esc,true);document.addEventListener('pointerdown',buiten);
    return()=>{document.removeEventListener('keydown',esc,true);document.removeEventListener('pointerdown',buiten);};
  },[open,sluit]);
  const inhoud=open&&typeof document!=='undefined'?createPortal(
    <>
      {blad?<div className='info-kaart-scherm' aria-hidden='true'/>:null}
      <div ref={venster} id={id} role='dialog' aria-modal={blad||undefined} aria-labelledby={`${id}-kop`}
        className={`info-tip-tekst info-kaart${blad?' is-blad':''}`} style={plek}>
        <div className='info-kaart-kop'>
          <span className='info-kaart-teken' aria-hidden='true'><HulpTeken/></span>
          <strong id={`${id}-kop`}>{kaart}</strong>
          <button type='button' className='info-kaart-sluit' aria-label={sluitLabel||'×'} onClick={()=>sluit()}>×</button>
        </div>
        <div className='info-kaart-inhoud'><SluitContext.Provider value={()=>sluit(false)}>{children}</SluitContext.Provider></div>
      </div>
    </>,document.body):null;
  return <span ref={wortel} className={`info-tip info-tip--kaart${className?` ${className}`:''}`} data-open={open||undefined}>
    <button ref={knop} type='button' className='info-tip-knop' aria-label={label} aria-expanded={open} aria-haspopup='dialog' aria-controls={open?id:undefined}
      onClick={()=>(open?sluit():setOpen(true))}><HulpTeken/></button>
    {inhoud}
  </span>;
}
