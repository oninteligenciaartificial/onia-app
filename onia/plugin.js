/* ONIA en la app de Hermes de la PC (tarjeta 03b, 26-nov): Fábricas y Montaje, como en el panel web.
   Los datos y el estilo salen del mismo plugin_api.py del servidor (plugins/onia/dashboard), por ctx.rest: la conexión SSH
   que la app ya tiene, sin puertos nuevos. ctx.rest sólo trae JSON, así que el video y la miniatura llegan en base64, y los
   botones pasan por el puente /tablero de plugin_api.py (la app no alcanza las rutas del tablero de Hermes).
   Lo que se dibuja es copia de plugins/onia/dashboard/dist/index.js: un cambio de pantalla se hace en los dos.
   Se instala en la PC desde la app: Capacidades → Complementos → Instalar desde Git, con
   https://github.com/oninteligenciaartificial/onia-app#onia, un repo público que lleva sólo una copia de este archivo
   (onia-empresa es privado y la laptop no lo baja sin clave; Sergio, 26-nov). Este es el original: se cambia acá y se copia
   allá (scripts/panel/LEEME.md). Acá no va ningún dato ni clave: todo llega del servidor, con la sesión identificada. */
import { ROUTES_AREA, SIDEBAR_NAV_AREA } from '@hermes/plugin-sdk'
import { createElement as h, Fragment, useCallback, useEffect, useRef, useState } from 'react'

const CADA = 15000 // cada cuánto se vuelve a pedir el estado, con la pantalla a la vista
const ZONA = 'America/La_Paz'
const RUTA = '/onia'

const ESTADOS = {
  trabajando: ['Trabajando', 'azul'], 'en-curso': ['En curso', 'azul'],
  'te-espera': ['Te espera', 'amarillo'], trabada: ['Trabada', 'rojo'],
  lista: ['Lista', 'verde'], 'en-cola': ['En cola', 'gris'], libre: ['Libre', 'gris'], 'en-espera': ['En espera', 'gris'],
  falta: ['Falta', 'gris'], 'sin-armar': ['Sin armar', 'gris'], cerrada: ['Cerrada', 'gris'],
  descartada: ['Descartada', 'gris'], 'sin-cerrar': ['Sin cerrar', 'gris']
}

// Lo propio de la app, encima de la hoja del panel web: fondo propio (la app puede estar en claro) y el menú arriba siempre.
const AJUSTES = `
.onia-app { height: 100%; overflow: auto; background: #0d0f12; padding: 24px; }
.onia-app .onia { padding-bottom: 0; }
.onia-app .onia-nav { position: sticky; top: -24px; bottom: auto; z-index: 5; background: #0d0f12; border: 0; padding: 0 0 16px; gap: 4px; justify-content: start; }
.onia-app .onia-nav::before { display: none; }
.onia-app .onia-nav button { flex: none; flex-direction: row; gap: 9px; font-size: 14px; padding: 10px 16px; border-radius: 12px; }
.onia-app .onia-nav button[aria-current] { background: var(--o-caja2); }
.onia-app .onia-nav em { position: static; }
`

let ctx = null // lo deja register(); las piezas lo usan para hablar con el servidor
const api = (ruta, opciones) => ctx.rest(ruta, opciones)
const mensaje = (e) => String((e && e.message) || e)

// --- textos ---

const fecha = (segundos, opciones) =>
  new Intl.DateTimeFormat('es-BO', { timeZone: ZONA, ...opciones }).format(new Date(segundos * 1000))
const dia = (s) => fecha(s, { day: 'numeric', month: 'short' })
const hora = (s) => fecha(s, { hour: '2-digit', minute: '2-digit', hour12: false })
const plata = (n) => n.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const hace = (s) => {
  const m = Math.max(0, Math.round((Date.now() / 1000 - s) / 60))
  if (m < 1) return 'recién'
  if (m < 60) return `${m} min`
  return m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`
}
const tiempo = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`)
const sitio = (url) => url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]

// Los enlaces se abren en el navegador de la PC, no dentro de la app.
const Enlace = ({ href, className, children }) =>
  h('a', { href, className, onClick: (e) => { e.preventDefault(); ctx.os.openExternal(href) } }, children)

// --- piezas ---

const Pildora = ({ estado, texto }) => {
  const [nombre, tono] = ESTADOS[estado] || [estado, 'gris']
  return h('span', { className: `onia-pildora onia-${tono}` }, h('i', { className: 'onia-punto', 'aria-hidden': true }), texto || nombre)
}

const Vacio = ({ children }) => h('p', { className: 'onia-vacio' }, children)

// Una imagen o un video del servidor: llega en base64 por ctx.rest y se muestra como archivo local.
function useArchivo (ruta, pedir) {
  const [url, setUrl] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => {
    if (!pedir) return undefined
    let vivo = true; let propia = null
    setError(null)
    api(ruta, { timeoutMs: 300000 }) // la primera vez el servidor arma la vista previa: puede tardar
      .then((r) => {
        const bytes = Uint8Array.from(atob(r.datos), (c) => c.charCodeAt(0))
        if (vivo) { propia = URL.createObjectURL(new Blob([bytes], { type: r.tipo })); setUrl(propia) }
      })
      .catch((e) => vivo && setError(mensaje(e)))
    return () => { vivo = false; if (propia) URL.revokeObjectURL(propia); setUrl(null) }
  }, [ruta, pedir])
  return [url, error]
}

const Miniatura = ({ id }) => {
  const [url] = useArchivo(`/miniatura-datos/${id}`, true)
  return h('span', { className: 'onia-mini' }, url && h('img', { src: url, alt: '' }))
}

const Reproductor = ({ id }) => {
  const [ver, setVer] = useState(false)
  const [url, error] = useArchivo(`/video-datos/${id}`, ver)
  useEffect(() => setVer(false), [id])
  if (url) return h('video', { className: 'onia-video', src: url, controls: true, autoPlay: true, playsInline: true })
  const pesado = error && /413|demasiado/.test(error)
  return h('button', { className: 'onia-video onia-video-tapa', onClick: () => setVer(true), disabled: (ver && !error) || pesado },
    h(Miniatura, { id }),
    h('span', { className: 'onia-video-boton' },
      pesado ? 'Pesa demasiado para la app: miralo en el panel web' : error ? 'No se pudo abrir. Tocá para reintentar' : ver ? 'Preparando la vista previa…' : 'Ver el video'))
}

// --- textos largos: el Markdown que escriben las áreas ---

const enLinea = (texto) =>
  texto.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:[^)\s]+\)|https?:\/\/[^\s)]+)/g).map((t, i) => {
    const enlace = t.match(/^\[([^\]]+)\]\((https?:[^)\s]+)\)$/)
    if (enlace) return h(Enlace, { key: i, href: enlace[2] }, enlace[1])
    if (/^https?:\/\//.test(t)) return h(Enlace, { key: i, href: t }, sitio(t))
    if (/^\*\*.+\*\*$/.test(t)) return h('b', { key: i }, t.slice(2, -2))
    if (/^`.+`$/.test(t)) return h('code', { key: i }, t.slice(1, -1))
    return t
  })

const Marcado = ({ texto }) => {
  const bloques = []
  const ultimo = () => bloques[bloques.length - 1]
  for (const linea of texto.split('\n')) {
    if (ultimo() && ultimo().tipo === 'cita' && ultimo().abierta) { // un bloque entre ``` va tal cual, con sus renglones
      if (linea.trim() === '```') ultimo().abierta = false
      else ultimo().lineas.push(linea)
      continue
    }
    if (linea.startsWith('```')) { bloques.push({ tipo: 'cita', lineas: [], abierta: true }); continue }
    const titulo = linea.match(/^(#{1,4})\s+(.+)/); const item = linea.match(/^\s*(?:[-*]|(\d+)\.)\s+(.+)/)
    if (titulo) bloques.push({ tipo: 'titulo', nivel: titulo[1].length, texto: titulo[2] })
    else if (/^-{3,}\s*$/.test(linea)) bloques.push({ tipo: 'raya' })
    else if (item) {
      if (!ultimo() || ultimo().tipo !== 'lista') bloques.push({ tipo: 'lista', items: [] })
      ultimo().items.push({ numero: item[1], texto: item[2] })
    } else if (/^\|/.test(linea)) {
      if (!ultimo() || ultimo().tipo !== 'tabla') bloques.push({ tipo: 'tabla', filas: [] })
      if (!/^\|[\s:|-]+\|?\s*$/.test(linea)) ultimo().filas.push(linea.replace(/^\||\|\s*$/g, '').split('|').map((c) => c.trim()))
    } else if (!linea.trim()) bloques.push({ tipo: 'corte' })
    else if (ultimo() && ultimo().tipo === 'parrafo') ultimo().texto += ` ${linea.trim()}`
    else if (ultimo() && ultimo().tipo === 'lista' && /^\s{2,}/.test(linea)) ultimo().items[ultimo().items.length - 1].texto += ` ${linea.trim()}`
    else bloques.push({ tipo: 'parrafo', texto: linea.trim() })
  }
  const dibujar = {
    titulo: (b, k) => h(b.nivel === 1 ? 'h2' : b.nivel === 2 ? 'h4' : 'h5', { key: k }, enLinea(b.texto)),
    raya: (b, k) => h('hr', { key: k }),
    corte: () => null,
    cita: (b, k) => h('div', { key: k, className: 'onia-cita' }, b.lineas.join('\n')),
    parrafo: (b, k) => h('p', { key: k }, enLinea(b.texto)),
    lista: (b, k) => h('ul', { key: k }, b.items.map((x, i) => h('li', { key: i, 'data-n': x.numero ? `${x.numero}.` : undefined }, enLinea(x.texto)))),
    tabla: (b, k) => h('div', { key: k, className: 'onia-tabla' }, h('table', null, h('tbody', null, b.filas.map((f, i) =>
      h('tr', { key: i }, f.map((c, j) => h(i ? 'td' : 'th', { key: j }, enLinea(c))))))))
  }
  return h('div', { className: 'onia-marcado' }, bloques.map((b, i) => dibujar[b.tipo](b, i)))
}

const Lector = ({ id, nombres }) => {
  const [abierto, setAbierto] = useState(nombres[0] === 'informe.md' ? null : nombres[0])
  const [texto, setTexto] = useState(null)
  useEffect(() => {
    if (!abierto) return undefined
    let vivo = true
    setTexto(null)
    api(`/texto/${id}/${encodeURIComponent(abierto)}`)
      .then((r) => vivo && setTexto(r.texto)).catch(() => vivo && setTexto('No se pudo leer este texto.'))
    return () => { vivo = false }
  }, [id, abierto])
  return h('div', { className: 'onia-lector' },
    h('div', { className: 'onia-filtros', role: 'group', 'aria-label': 'Textos' }, nombres.map((n) =>
      h('button', { key: n, 'aria-pressed': abierto === n, onClick: () => setAbierto(abierto === n ? null : n) }, n.replace(/\.md$/, '')))),
    abierto && (texto == null ? h('p', { className: 'onia-suave' }, 'Abriendo…') : h(Marcado, { texto })))
}

// --- mandar: aprobar, devolver, contestar y pedir otra versión, por el puente /tablero de plugin_api.py ---

const QUIEN = 'Sergio (app)'
const enviar = (ruta, metodo, datos) => api(`/tablero${ruta}`, { method: metodo, body: datos })

// Antes de mandar se vuelve a leer la tarjeta: si cambió desde que se mostró, no se toca.
const comprobar = async (id, estado) => {
  const { task } = await api(`/tablero/tasks/${id}`)
  if (task.status !== estado) throw new Error('La tarjeta cambió mientras tanto. Esperá unos segundos y mirala de nuevo.')
  return task
}
const comentar = (id, texto) => enviar(`/tasks/${id}/comments`, 'POST', { body: texto, author: QUIEN })

const MANDAR = {
  aprobar: async (t) => { await comprobar(t.id, 'review'); await enviar(`/tasks/${t.id}`, 'PATCH', { status: 'done', summary: 'Aprobado por Sergio desde la app' }) },
  devolver: async (t, texto) => {
    await comprobar(t.id, 'review')
    await comentar(t.id, `Devuelta por Sergio. Qué cambiar: ${texto}`)
    await enviar(`/tasks/${t.id}`, 'PATCH', { status: 'ready' })
  },
  contestar: async (t, texto) => {
    await comprobar(t.id, t.estado)
    if (t.clase === 'pregunta' && !t.con_area) { await enviar(`/tasks/${t.id}`, 'PATCH', { status: 'done', summary: `Sergio: ${texto}` }); return }
    await comentar(t.id, texto)
    if (t.clase === 'pregunta') await enviar(`/tasks/${t.id}`, 'PATCH', { status: 'ready' })
  },
  version: async (t, texto, clave) => {
    const original = await comprobar(t.id, 'done')
    const archivo = t.carpeta && t.textos.length ? `${t.carpeta}/${t.textos[0]}` : t.carpeta
    const cuerpo = [`Otra versión de ${t.id}, pedida por Sergio desde la app.`, `Qué cambiar: ${texto}`, archivo && `Archivo: ${archivo}`,
      '', 'Pedido original:', original.body || original.title].filter((l) => l != null).join('\n')
    const { task } = await enviar('/tasks', 'POST', {
      title: `Otra versión: ${t.titulo}`, body: cuerpo, assignee: original.assignee, project_id: original.project_id, idempotency_key: clave
    })
    // Si el aviso no se puede pedir, la tarjeta queda creada igual.
    await enviar(`/tasks/${task.id}/home-subscribe/telegram`, 'POST', {}).catch(() => {})
  }
}

const ACCIONES = {
  aprobar: { boton: 'Aprobar', hecho: 'Aprobada. La tarjeta quedó cerrada.', pregunta: '¿La das por buena? La tarjeta se cierra.' },
  devolver: { boton: 'Devolver', hecho: 'Devuelta. Vuelve a la misma área con tu motivo.', pide: 'Qué hay que cambiar', pregunta: 'Vuelve a la misma área y gasta cupo.' },
  contestar: { boton: 'Contestar', hecho: 'Respuesta guardada.', pide: 'Tu respuesta' },
  anotar: { boton: 'Anotar respuesta', hecho: 'Quedó anotada. La sigue una sesión de Claude.', pide: 'Tu respuesta' },
  version: { boton: 'Pedir otra versión', hecho: 'Pedida. Te avisa por Telegram cuando esté.', pide: 'Qué querés distinto', pregunta: 'Crea una tarjeta nueva y gasta cupo.' }
}

function Acciones ({ t, cuales, listo }) {
  const [abierta, setAbierta] = useState(null)
  const [texto, setTexto] = useState('')
  const [mandando, setMandando] = useState(false)
  const [aviso, setAviso] = useState(null)
  const clave = useRef(null)
  const ocupado = useRef(false) // `mandando` tarda un instante en verse: el segundo toque llega antes
  const abrir = (cual) => {
    clave.current = `app-${t.id}-${Date.now()}` // un pedido, una tarjeta: tocar dos veces no la duplica
    setAbierta(cual); setTexto(''); setAviso(null)
  }
  const a = abierta && ACCIONES[abierta]
  const mandar = async () => {
    if (ocupado.current) return
    ocupado.current = true
    setMandando(true)
    try {
      await MANDAR[abierta === 'anotar' ? 'contestar' : abierta](t, texto.trim(), clave.current)
      setAviso([a.hecho, 'bien'])
      setAbierta(null)
      setTimeout(listo, 1500) // que se llegue a leer antes de que la lista se actualice
    } catch (e) {
      setAviso([`No se pudo: ${mensaje(e)}`, 'mal'])
    } finally { ocupado.current = false; setMandando(false) }
  }
  const tope = t.detalle && /^Tope de /.test(t.detalle)
  return h('div', { className: 'onia-acciones' },
    !a && !(aviso && aviso[1] === 'bien') && cuales.map((c, i) =>
      h('button', { key: c, className: `onia-accion${i ? '' : ' onia-accion-primera'}`, onClick: () => abrir(c) }, ACCIONES[c].boton)),
    a && h('div', { className: 'onia-formulario' },
      a.pregunta && h('p', null, a.pregunta),
      a.pide && h('textarea', {
        value: texto, rows: 3, 'aria-label': a.pide, disabled: mandando,
        placeholder: tope ? 'El total nuevo, así: TOPE: 8 USD' : a.pide, onChange: (e) => setTexto(e.target.value)
      }),
      h('button', { className: 'onia-accion onia-accion-primera', disabled: mandando || (a.pide && !texto.trim()), onClick: mandar }, mandando ? 'Mandando…' : a.boton),
      h('button', { className: 'onia-accion', disabled: mandando, onClick: () => setAbierta(null) }, 'Cancelar')),
    aviso && h('p', { className: `onia-aviso onia-aviso-${aviso[1]}`, role: 'status' }, aviso[0]))
}

const QUE_HACER = { entrega: ['aprobar', 'devolver'], pregunta: ['contestar'], anotar: ['anotar'] }

// --- fábricas ---

const Tarea = ({ t, estado }) =>
  h('p', { className: 'onia-tarea' }, h(Pildora, { estado, texto: t.paso || undefined }), h('span', null, t.titulo), t.desde && h('small', null, hace(t.desde)))

const Celda = ({ titulo, children }) => h('div', { className: 'onia-celda' }, h('small', { className: 'onia-celda-titulo' }, titulo), children)

const Fabrica = ({ f }) =>
  h('section', { className: `onia-fabrica onia-fabrica-${f.estado}` },
    h('header', null, h('div', null, h('h2', null, f.nombre), h('small', null, f.quien)), h(Pildora, { estado: f.estado })),
    f.estado === 'cerrada'
      ? h('p', { className: 'onia-cerrada' }, f.nota)
      : h(Fragment, null,
        h(Celda, { titulo: 'Entra' }, f.entra.map((e) => h('p', { key: e }, e))),
        h(Celda, { titulo: 'En fábrica' },
          f.haciendo.map((t) => h(Tarea, { key: t.id, t, estado: 'trabajando' })),
          !f.haciendo.length && h('p', { className: 'onia-suave' }, f.nota || 'Nada en marcha')),
        h(Celda, { titulo: 'Revisión' },
          f.revisando.map((t) => h(Tarea, { key: t.id, t, estado: 'trabajando' })),
          f.te_espera.map((t) => h(Tarea, { key: t.id, t, estado: 'te-espera' })),
          f.trabadas.map((t) => h(Tarea, { key: t.id, t, estado: 'trabada' })),
          !f.revisando.length && !f.te_espera.length && !f.trabadas.length && h('p', { className: 'onia-suave' }, f.revisa)),
        h(Celda, { titulo: 'Destino' }, f.destino.map((x) => h('p', { key: x }, x)))))

const Fabricas = ({ d }) =>
  h('div', { className: 'onia-fabricas' },
    h('div', { className: 'onia-cabecera', 'aria-hidden': true }, ['Fábrica', 'Entra', 'En fábrica', 'Revisión', 'Destino'].map((c) => h('span', { key: c }, c))),
    d.fabricas.map((f) => h(Fabrica, { key: f.nombre, f })))

// --- sala de montaje ---

const TIPOS = [['todo', 'Todo'], ['video', 'Videos'], ['guion', 'Guiones'], ['recurso', 'Recursos'], ['documento', 'Documentos']]
const LETRA = { video: 'V', guion: 'G', recurso: 'R', documento: 'D' }

const Pasos = ({ pasos }) =>
  h('ol', { className: 'onia-pasos' }, pasos.map((p, i) =>
    h('li', { key: i },
      h('i', { className: `onia-marca onia-marca-${p.abierta ? 'azul' : p.veredicto === 'bueno' ? 'verde' : p.veredicto ? 'amarillo' : 'gris'}`, 'aria-hidden': true }),
      h('b', null, p.rol),
      p.veredicto && h('span', { className: 'onia-veredicto' }, p.veredicto === 'bueno' ? 'Aprobado' : p.veredicto === 'frenar' ? 'Frenado' : 'Pidió cambios'),
      h('small', null, p.abierta ? 'en curso' : [p.minutos != null && `${p.minutos < 1 ? 'menos de 1' : Math.round(p.minutos)} min`, p.usd != null && `${plata(p.usd)} USD eq.`].filter(Boolean).join(' · ') || 'sin recibo'))))

const Detalle = ({ e, d, volver, pedir }) => {
  const { repo } = d; const espera = d.espera.find((t) => t.id === e.id)
  const [todas, setTodas] = useState(false)
  useEffect(() => setTodas(false), [e.id])
  const pasos = h(Fragment, null, h('h3', null, 'Pasos'), h(Pasos, { pasos: e.pasos }))
  return h('article', { className: 'onia-detalle' },
    h('button', { className: 'onia-volver', onClick: volver }, 'Volver a la lista'),
    h('header', null, h('h2', null, e.titulo), h(Pildora, { estado: e.estado })),
    h('p', { className: 'onia-suave' }, `${e.area} · ${dia(e.fecha)}, ${hora(e.fecha)} · ${e.minimo ? 'al menos ' : ''}${tiempo(e.minutos)} · ${plata(e.usd)} USD equivalentes`),
    espera && h(Acciones, { key: `${e.id}-${e.tablero}`, t: espera, cuales: QUE_HACER[espera.clase], listo: pedir }),
    e.tablero === 'done' && e.carpeta && h(Acciones, { key: `${e.id}-${e.tablero}`, t: e, cuales: ['version'], listo: pedir }),
    h('div', { className: e.video ? 'onia-con-video' : '' },
      e.video && h(Reproductor, { id: e.id }),
      h('div', null,
        e.reemplazada && h('p', { className: 'onia-nota' }, 'Una versión más nueva usó la misma carpeta: el video de ésta ya no está.'),
        e.resumen && h('p', { className: 'onia-resumen' }, e.resumen),
        Object.entries(e.guion).filter(([, v]) => v).map(([c, v]) => h('p', { key: c, className: 'onia-campo' }, h('small', null, c), v)),
        e.tipo === 'video' && pasos,
        e.textos.length > 0 && h(Fragment, null, h('h3', null, 'Leer'), h(Lector, { key: e.id, id: e.id, nombres: e.textos })),
        e.tipo !== 'video' && pasos,
        e.generado && h(Fragment, null, h('h3', null, 'Generado con IA'), h('p', null, e.generado)),
        h('h3', null, 'Fuentes'),
        e.fuentes.length
          ? h('ul', { className: 'onia-fuentes' }, (todas ? e.fuentes : e.fuentes.slice(0, 5)).map((u) =>
            h('li', { key: u }, h(Enlace, { href: u }, sitio(u)))))
          : h('p', { className: 'onia-suave' }, 'Ninguna guardada.'),
        e.fuentes.length > 5 && h('button', { className: 'onia-enlace', onClick: () => setTodas(!todas) }, todas ? 'Ver menos' : `Ver las ${e.fuentes.length}`),
        e.estado === 'lista' && e.carpeta && h(Enlace, { className: 'onia-enlace', href: `${repo}/tree/main/${e.carpeta}` }, 'Abrir la carpeta en GitHub'))))
}

const Montaje = ({ d, elegida, setElegida, pedir }) => {
  const [tipo, setTipo] = useState('todo')
  const lista = d.entregas.filter((e) => e.carpeta && (tipo === 'todo' || e.tipo === tipo)) // sin carpeta no hay entrega que mirar
  const actual = d.entregas.find((e) => e.id === elegida)
  const ancha = window.matchMedia('(min-width: 1024px)').matches
  const mostrada = actual || (ancha ? lista[0] : null)
  return h('div', { className: `onia-montaje${actual ? ' onia-montaje-abierto' : ''}` },
    h('div', { className: 'onia-entregas' },
      h('div', { className: 'onia-filtros', role: 'group', 'aria-label': 'Qué mostrar' }, TIPOS.map(([clave, nombre]) =>
        h('button', { key: clave, 'aria-pressed': tipo === clave, onClick: () => { setTipo(clave); setElegida(null) } }, nombre))),
      lista.length
        ? h('ul', null, lista.map((e) =>
          h('li', { key: e.id },
            h('button', { className: 'onia-entrega', 'aria-current': mostrada && mostrada.id === e.id ? 'true' : undefined, onClick: () => setElegida(e.id) },
              e.video ? h(Miniatura, { id: e.id }) : h('span', { className: 'onia-mini onia-mini-letra', 'aria-hidden': true }, LETRA[e.tipo]),
              h('span', { className: 'onia-entrega-texto' }, h('b', null, e.titulo),
                h('small', null, [e.area, dia(e.fecha), e.duracion && `${e.duracion} s`].filter(Boolean).join(' · '))),
              h(Pildora, { estado: e.estado })))))
        : h(Vacio, null, 'Todavía no hay nada de este tipo.')),
    mostrada && h(Detalle, { e: mostrada, d, pedir, volver: () => setElegida(null) }))
}

// --- la página ---

const PANTALLAS = [['fabricas', 'Fábricas', Fabricas], ['montaje', 'Montaje', Montaje]]

// La hoja de estilo del panel web, pedida al servidor. Si falla (un servidor viejo sin /estilo, la conexión caída), se
// vuelve a pedir con cada actualización de los datos hasta que llegue.
let estilo = null
let conEstilo = false
let pidiendo = false
const ponerEstilo = () => {
  if (conEstilo || pidiendo) return
  if (!estilo) {
    estilo = document.createElement('style')
    estilo.dataset.onia = 'estilo'
    estilo.textContent = AJUSTES
    document.head.appendChild(estilo)
  }
  pidiendo = true
  api('/estilo')
    .then((r) => { if (estilo) { estilo.textContent = r.css.replace(/@font-face[^}]*}/g, '') + AJUSTES; conEstilo = true } })
    .catch(() => {})
    .finally(() => { pidiendo = false })
}
const quitarEstilo = () => { if (estilo) estilo.remove(); estilo = null; conEstilo = false }

function Pagina () {
  const [d, setD] = useState(null)
  const [error, setError] = useState(null)
  const [elegida, setElegida] = useState(null)
  const [pantalla, setPantalla] = useState(() => ctx.storage.get('pantalla', 'fabricas'))
  const raiz = useRef(null)

  useEffect(ponerEstilo, [])
  const pedir = useCallback(() => {
    if (document.hidden) return
    api('/estado').then((r) => { setD(r); setError(null); ponerEstilo() }).catch((e) => setError(mensaje(e)))
  }, [])
  useEffect(() => {
    pedir()
    const reloj = setInterval(pedir, CADA)
    document.addEventListener('visibilitychange', pedir)
    return () => { clearInterval(reloj); document.removeEventListener('visibilitychange', pedir) }
  }, [pedir])

  const ir = (clave) => {
    setPantalla(clave)
    ctx.storage.set('pantalla', clave)
    if (raiz.current) raiz.current.scrollTop = 0
  }
  const [, , Vista] = PANTALLAS.find(([c]) => c === pantalla) || PANTALLAS[0]
  const avisos = d ? d.fabricas.reduce((n, f) => n + f.te_espera.length + f.trabadas.length, 0) : 0
  return h('div', { className: 'onia-app', ref: raiz },
    h('div', { className: 'onia' },
      h('nav', { className: 'onia-nav', 'aria-label': 'Pantallas de ONIA' }, PANTALLAS.map(([clave, nombre]) =>
        h('button', { key: clave, 'aria-current': pantalla === clave ? 'page' : undefined, onClick: () => ir(clave) },
          h('i', { className: `onia-icono onia-icono-${clave}`, 'aria-hidden': true }), nombre,
          clave === 'fabricas' && avisos > 0 && h('em', null, avisos),
          clave === 'montaje' && d && d.espera.length > 0 && h('em', null, d.espera.length)))),
      error && h('p', { className: 'onia-error', role: 'alert' }, d ? 'Sin conexión con el servidor: se muestra lo último que llegó.' : `No se pudieron leer los datos (${error}).`),
      d ? h(Vista, { d, elegida, setElegida, pedir }) : !error && h('p', { className: 'onia-vacio' }, 'Cargando…'),
      d && h('p', { className: 'onia-pie' }, `Datos de las ${fecha(d.ahora, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}, hora de Bolivia. Se actualiza solo. Hoy, Gastos, Números y Leer están en el panel web.`)))
}

export default {
  id: 'onia', // igual que la carpeta y que el plugin_api.py del servidor (/api/plugins/onia)
  name: 'ONIA',
  register (c) {
    ctx = c
    c.onDispose(quitarEstilo)
    c.registerMany([
      { id: 'pagina', area: ROUTES_AREA, data: { path: RUTA }, render: () => h(Pagina, {}) },
      { id: 'menu', area: SIDEBAR_NAV_AREA, order: 5, data: { path: RUTA, label: 'ONIA', codicon: 'dashboard' } }
    ])
  }
}
