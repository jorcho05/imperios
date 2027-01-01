<div align="center">

# 🌍 Imperios

### Estrategia mundial por turnos, online y en tu navegador

Recursos al estilo de los juegos de comercio y colonización · Conquista con dados · Partidas online con amigos sin instalar nada

[![Jugar ahora](https://img.shields.io/badge/▶_Jugar_ahora-jorcho05.github.io%2Fimperios-f0b429?style=for-the-badge)](https://jorcho05.github.io/imperios/)

![Plataforma](https://img.shields.io/badge/plataforma-móvil_·_tablet_·_ordenador-3a86ff?style=flat-square)
![Jugadores](https://img.shields.io/badge/jugadores-2–6-38d86b?style=flat-square)
![Online](https://img.shields.io/badge/online-P2P_(WebRTC)-a35cff?style=flat-square)
![Sin dependencias](https://img.shields.io/badge/JavaScript-sin_frameworks-ffd23f?style=flat-square)
![Idioma](https://img.shields.io/badge/idioma-español-e63946?style=flat-square)

</div>

---

<div align="center">
<img src="img/portada.jpg" alt="Imperios en ordenador y móvil" width="820">
</div>

> [!NOTE]
> **Imperios ya se puede jugar en móvil, tablet y ordenador**, con un diseño propio para cada pantalla, y se pueden mezclar en la misma partida.
> El juego sigue en desarrollo: puede quedar algún fallo que todavía no conozca. Lo iré puliendo y mejorando con el tiempo.
> **¿Has encontrado un fallo o se te ocurre una mejora? [Escríbeme sin problema](#-mejoras-fallos-y-contacto).**

---

## 📖 Índice

- [¿Qué es Imperios?](#-qué-es-imperios)
- [Características](#-características)
- [Cómo empezar una partida](#-cómo-empezar-una-partida)
- [Reglas](#-reglas)
- [Controles](#-controles)
- [Cómo funciona el modo online](#-cómo-funciona-el-modo-online)
- [Detalles técnicos](#-detalles-técnicos)
- [Ejecutarlo en local](#-ejecutarlo-en-local)
- [Estructura del proyecto](#-estructura-del-proyecto)
- [Hoja de ruta](#-hoja-de-ruta)
- [Mejoras, fallos y contacto](#-mejoras-fallos-y-contacto)
- [Créditos](#-créditos)

---

## 🎯 ¿Qué es Imperios?

**Imperios** es un juego de estrategia por turnos para **2 a 6 jugadores** que se desarrolla sobre un **mapa real del mundo en pixel art**, dividido en **45 territorios**.

Cada territorio produce uno de los cinco materiales del juego cuando sale su número en los dados. Con ellos construyes conexiones entre territorios, ocupas nuevas regiones, levantas ciudades y reclutas tropas. Para crecer también puedes **atacar a tus rivales** y arrebatarles sus territorios.

Gana quien consiga primero los puntos de victoria necesarios.

Cada jugador juega **desde su propio móvil, tablet u ordenador**. Basta con compartir un código de sala o un enlace.

---

## ✨ Características

| | |
|---|---|
| 🗺️ **Mapa real del mundo** | 45 territorios generados a partir de datos geográficos reales y agrupados por regiones para que el juego sea ágil y legible. |
| 🌾 **Cinco materiales** | Alimentos 🌾, Madera 🪵, Metal ⛏️, Energía ⚡ y Oro 🪙, repartidos según el clima y la geografía de cada zona. |
| 🛣️ **Conexiones según la geografía** | Carretera entre vecinos, puente en estrechos, barco en mares cortos y avión a cualquier parte del mundo. |
| ⚔️ **Combate con dados** | Ataques explicados paso a paso, con probabilidades antes de atacar y comparación de dados pareja a pareja. |
| <img src="img/ladron.png" alt="" height="16"> **El ladrón y la corrupción** | Con un 7, el territorio elegido queda *corrupto*, deja de producir y se marca claramente en el mapa. |
| 📱 **Móvil, tablet y ordenador** | Interfaz específica para cada pantalla, también con el móvil en horizontal. En pantallas táctiles, al tocar un territorio se abre su ficha con los botones para actuar. |
| 🏆 **Ceremonia de victoria** | El imperio ganador se extiende por el mapa y aparece su nombre con corona, fuegos artificiales, podio y resultados. |
| 🌐 **Multijugador online** | Salas privadas sin registro ni servidores propios: la partida vive en el dispositivo del anfitrión. |
| 🔁 **Partidas resistentes** | Si el anfitrión se va, otro jugador recoge la sala automáticamente y la partida continúa. |
| 🎬 **Animaciones y sonido** | Pixel art animado sobre el mapa y efectos de sonido sintetizados. Velocidad ajustable o animaciones desactivables. |
| 🔍 **Zoom inteligente** | Las fichas y los nombres crecen al acercarte y siempre quedan dentro de su territorio. |
| ⚡ **Sin instalación** | Se puede añadir a la pantalla de inicio como una app, pero no hace falta: se juega directamente en el navegador: HTML, CSS y JavaScript sin frameworks ni compilación. |

---

## 🚀 Cómo empezar una partida

1. Entra en **[jorcho05.github.io/imperios](https://jorcho05.github.io/imperios/)** desde el móvil, la tablet o el ordenador.
2. Escribe tu nombre y pulsa **Crear sala**.
3. En la sala de espera, pulsa **📋 Copiar** (o **📤 Invitar** en el móvil) y envía el enlace a tus amigos. También pueden entrar con el **código de 5 caracteres** desde *Unirse a una sala*.
4. Cada jugador puede elegir su color pulsando su círculo.
5. Cuando estéis todos, el anfitrión (👑) pulsa **Empezar partida**.

> 💡 **¿Quieres probarlo tú solo?** Abre el juego en dos pestañas: crea la sala en una y únete desde la otra.

---

## 📜 Reglas

### Objetivo

Gana el primer jugador que alcanza **10 puntos** en partidas de 2 a 4 jugadores, u **8 puntos** con 5 o 6 jugadores.

| Fuente de puntos | Puntos |
|---|:---:|
| Cada territorio propio | **+1** |
| Cada ciudad | **+1** |
| **Mayor red** (más conexiones construidas, mínimo 5) | **+2** |
| **Mayor ejército** (más territorios conquistados, mínimo 3) | **+2** |

### 1 · Colocación inicial

Por turnos, en orden de ida y vuelta, cada jugador elige **dos territorios libres**:

- El primero es su **capital** y empieza con 3 tropas.
- El segundo empieza con 2 tropas y le da sus **materiales iniciales**: el suyo y el de dos territorios vecinos.

### 2 · El turno

1. **🎲 Tirar los dados.** Todos los territorios cuyo número coincide con la tirada producen su material para su dueño. El **6 y el 8** son los más probables y se marcan en rojo. La **capital** da además 1 material extra en cada turno de su dueño.
2. **Acciones**, en el orden y las veces que quieras: conectar, ocupar, atacar, construir, reclutar y comerciar.
3. **Terminar turno.**

### 3 · Crisis: sale un 7

- Ese turno **nadie produce**.
- Quien tenga **más de 7 materiales** descarta la mitad, redondeando hacia abajo.
- El jugador activo mueve al **ladrón** a otro territorio, que queda **corrupto**:
  - deja de producir mientras el ladrón siga allí, y si es una capital tampoco da su material extra;
  - el jugador activo **roba 1 material** al azar a su dueño.

### 4 · Crecer: conexiones y ocupación

Para expandirte, primero **conecta** uno de tus territorios con otro. Después puedes **ocuparlo** si está libre o **atacarlo** si pertenece a un rival.

| Acción | Coste |
|---|---|
| 🛣️ **Carretera**: territorios vecinos | 🪵 1 · ⛏️ 1 |
| 🌉 **Puente**: estrecho muy corto | 🪵 2 · ⛏️ 1 |
| ⛴️ **Barco**: mar corto | 🪵 1 · ⚡ 1 |
| ✈️ **Avión**: cualquier territorio del mundo | ⛏️ 1 · ⚡ 1 · 🪙 1 |
| 🚩 **Ocupar** un territorio libre conectado (entra con 1 tropa) | 🌾 1 · 🪵 1 · ⛏️ 1 · 🪙 1 |
| 🏙️ **Ciudad**: producción ×2 y +1 punto | 🌾 2 · ⛏️ 3 |
| 🪖 **Reclutar** 1 tropa | 🌾 1 · ⚡ 1 |

### 5 · Combate

- Puedes atacar un territorio enemigo **conectado** con uno de los tuyos que tenga **2 o más tropas**.
- Tienes un máximo de **3 ataques por turno**.
- El **atacante** tira hasta **3 dados**, uno menos que sus tropas, porque siempre deja 1 tropa en casa.
- El **defensor** tira hasta **2 dados**.
- Los dados se ordenan de mayor a menor y se comparan **por parejas**. Quien saca menos pierde 1 tropa. **El empate lo gana el defensor.**
- Si el defensor se queda sin tropas, **conquistas el territorio**. Entran en él tantas tropas como dados tiraste.
- Las conexiones sirven en ambos sentidos: el rival también puede atacarte por ellas.

Antes de cada ataque, el juego muestra las **probabilidades exactas** de cada resultado posible.

### 6 · Comercio

- **Banca:** 4 materiales iguales por 1 del tipo que elijas.
- **Entre jugadores:** propón un intercambio. Solo puedes pedir materiales que ese jugador tenga. Al otro jugador le aparece en su pantalla y decide si lo acepta.

---

## 🎮 Controles

### Móvil y tablet

| Acción | Gesto |
|---|---|
| Ver un territorio y actuar sobre él | Tocarlo y usar los botones de su ficha |
| Acercar o alejar | Pellizcar · tocar dos veces para acercar |
| Mover el mapa | Arrastrar |
| Ver todo el mapa | Botón **⤢** |
| Puntos y registro de la partida | Botones **puntos** y **📜** |
| Reglas, sala y ajustes | Botón **☰** |
| Saltar una animación | Tocar el mapa |

### Ordenador

| Acción | Control |
|---|---|
| Zoom | Rueda del ratón · botones **＋ / －** · teclas **+ / -** |
| Mover el mapa | Arrastrar con el ratón |
| Ver todo el mapa | Botón **⤢** · tecla **0** |
| Información de un territorio | Pasar el ratón por encima |
| Tirar los dados | Botón inferior · tecla **R** |
| Terminar el turno | Botón inferior · tecla **Intro** |
| Saltar una animación | **Espacio** · clic en el mapa |
| Cancelar una acción | **Esc** · clic derecho |
| Reglas | Botón **Reglas** · tecla **H** |

La **velocidad de las animaciones** y el **volumen** se ajustan en el **menú** (y en la barra superior si la pantalla es ancha). Cada jugador los configura en su propio dispositivo.

---

## 🌐 Cómo funciona el modo online

Imperios no necesita servidor de juego propio. Las partidas se juegan **de dispositivo a dispositivo (P2P)** mediante WebRTC:

- **La sala vive en el dispositivo del anfitrión.** Quien crea la sala la aloja, y el resto de jugadores se conecta directamente a él. Un servidor público de PeerJS solo se usa para que los dispositivos se encuentren al principio. Si el anfitrión juega con el móvil, conviene que no cambie de app durante la partida.
- **Respaldo si no hay conexión directa.** Algunos routers, redes móviles y cortafuegos bloquean la conexión directa. En ese caso, los mensajes pasan automáticamente por servidores MQTT públicos, cifrados con una clave derivada del código de sala.
- **Relevo automático del anfitrión.** Si el anfitrión cierra el juego, otro jugador recoge la sala, con el mismo código, y la partida sigue sin perder nada.
- **Desconexiones.** Si un jugador se desconecta, sus turnos se pasan automáticamente. Puede volver a la partida abriendo el enlace con **el mismo nombre** y recupera su sitio.
- **Espectadores.** Quien entra con el enlace de una partida ya empezada puede verla en directo.
- **Privacidad.** No hay cuentas, registros ni partidas guardadas en ningún servidor. **Si todos los jugadores salen, la partida se pierde.**

---

## 🛠️ Detalles técnicos

- **Sin frameworks ni compilación.** HTML, CSS y JavaScript estándar con scripts clásicos. Las únicas librerías externas son [PeerJS](https://peerjs.com/) y [MQTT.js](https://github.com/mqttjs/MQTT.js), que se cargan desde un CDN.
- **Mapa generado en el navegador.** El juego trabaja a partir de datos TopoJSON del mundo:
  1. los decodifica y los proyecta con la proyección de Miller;
  2. los rasteriza en una cuadrícula de 900 columnas;
  3. calcula fronteras, costas y distancias;
  4. clasifica cada conexión posible como carretera, puente, barco o avión según la geografía;
  5. busca para cada territorio el mayor rectángulo interior donde colocar su ficha y su nombre.
- **Simulación determinista (*lockstep*).** Todas las acciones pasan por el anfitrión, que las ordena en un registro y las reenvía. Cada dispositivo ejecuta ese registro con el mismo código y con un generador de números aleatorios con semilla compartida (*mulberry32*). Así todos los jugadores tienen exactamente el mismo estado y cada uno ve sus propias animaciones. Quien se une o se reconecta reproduce el registro al instante para ponerse al día.
- **Renderizado en Canvas 2D.** Una capa estática en caché con el mapa, las conexiones y las fichas, más una capa dinámica para el relieve al pasar el ratón, los resaltados y los vehículos en movimiento. Las animaciones se basan en promesas y pueden acelerarse o saltarse.
- **Sonido sintetizado** con la Web Audio API, sin archivos de audio y sincronizado con cada animación.

---

## 💻 Ejecutarlo en local

No hace falta instalar nada:

```bash
git clone https://github.com/jorcho05/imperios.git
cd imperios
```

Después, abre `index.html` en el navegador o sírvelo con cualquier servidor estático, por ejemplo:

```bash
python -m http.server 8000
# y visita http://localhost:8000
```

> Las partidas online necesitan conexión a Internet, para PeerJS y para la tipografía.

---

## 📁 Estructura del proyecto

```
imperios/
├── index.html          # Estructura de la página y carga de scripts
├── manifest.webmanifest # Datos para instalarlo como app
├── css/
│   └── style.css       # Estilos de la interfaz
├── img/
│   ├── ladron.png      # Imagen del ladrón
│   ├── portada.jpg     # Imagen para compartir
│   └── icono*          # Iconos de la app
└── js/
    ├── data-world.js   # Datos geográficos del mundo (TopoJSON)
    ├── names-es.js     # Nombres de los países en español
    ├── util.js         # Utilidades comunes
    ├── mapgen.js       # Generación del mapa, territorios y conexiones
    ├── sprites.js      # Sprites pixel art del mapa
    ├── render.js       # Dibujado del mapa, fichas, cámara y zoom
    ├── sound.js        # Efectos de sonido sintetizados
    ├── anim.js         # Animaciones con sonido sincronizado
    ├── game.js         # Reglas, estado y ejecución determinista
    ├── auto.js         # Decisiones automáticas para jugadores desconectados
    ├── relay.js        # Conexión de respaldo cifrada (MQTT)
    ├── net.js          # Salas online P2P y relevo del anfitrión
    ├── victory.js      # Ceremonia de victoria
    ├── ui.js           # Interfaz, menús, ventanas y diseños por pantalla
    └── main.js         # Arranque
```

---

## 🗺️ Hoja de ruta

- [x] 📱 **Versión para móvil y tablet**, con interfaz adaptada y controles táctiles.
- [x] 🏆 **Animación de victoria** con el nombre del ganador.
- [ ] Mejoras de interfaz y de equilibrio a partir de las partidas jugadas.
- [ ] Corrección de los fallos que vayan apareciendo.

---

## 💬 Mejoras, fallos y contacto

Imperios es un proyecto personal que sigue creciendo. **Puede haber algún problema que todavía no haya descubierto**: hasta que esté pulido del todo es normal que aparezca algo, y lo iré mejorando con el paso del tiempo.

Si quieres proponer una mejora, contarme un fallo o simplemente decirme qué te ha parecido, **escríbeme sin problema**:

- 🐞 **Fallos y 💡 mejoras:** abre un [issue en GitHub](https://github.com/jorcho05/imperios/issues/new).
- 👤 **Perfil:** [@jorcho05](https://github.com/jorcho05)

Si es un fallo, ayuda mucho saber qué dispositivo y navegador usas, qué estabas haciendo y, si puedes, una captura.

---

## 🙏 Créditos

- **Datos geográficos:** [world-atlas](https://github.com/topojson/world-atlas), basados en [Natural Earth](https://www.naturalearthdata.com/) (dominio público).
- **Red:** [PeerJS](https://peerjs.com/) y [MQTT.js](https://github.com/mqttjs/MQTT.js) (licencia MIT).
- **Tipografía:** [Inter](https://rsms.me/inter/), vía Google Fonts (SIL Open Font License).
- Las marcas y logotipos de terceros que puedan aparecer pertenecen a sus respectivos propietarios.

<div align="center">

---

Hecho con ☕ y mucho pixel art · **[¡Juega ahora!](https://jorcho05.github.io/imperios/)**

</div>
