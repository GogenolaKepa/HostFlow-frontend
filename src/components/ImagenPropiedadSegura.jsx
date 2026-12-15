import {useEffect,useState} from 'react';
import api from '../services/api';
import {SESION_CERRADA} from '../services/session';
import {clasificarImagen} from '../services/imagenAutorizada';
export default function ImagenPropiedadSegura({src, reemplazo, onError, ...props}){
 const [imagen,setImagen]=useState(null);
 const [fallo,setFallo]=useState(false);
 useEffect(()=>{
  const destino=clasificarImagen(src,api.defaults.baseURL,window.location.origin),control=new AbortController();let blobUrl;
  setImagen(null);
  setFallo(!destino);
  const liberar=()=>{control.abort();if(blobUrl){URL.revokeObjectURL(blobUrl);blobUrl=undefined;}};
  const cerrar=()=>{liberar();setImagen(null);setFallo(true);};
  window.addEventListener(SESION_CERRADA,cerrar);
  if(destino&&!destino.privada)setImagen(destino.url);
  else if(destino){
   api.get(destino.url,{responseType:'blob',signal:control.signal}).then(({data})=>{
    if(control.signal.aborted)return;
    if(!['image/jpeg','image/png','image/webp'].includes(data?.type)||data.size>8*1024*1024){setFallo(true);return;}
    blobUrl=URL.createObjectURL(data);setImagen(blobUrl);
   }).catch(()=>{if(!control.signal.aborted)setFallo(true);});
  }
  return()=>{window.removeEventListener(SESION_CERRADA,cerrar);liberar();};
 },[src]);
 if(reemplazo&&fallo)return reemplazo;
 return <img {...props} src={imagen||undefined} onError={evento=>{setFallo(true);onError?.(evento);}}/>;
}
