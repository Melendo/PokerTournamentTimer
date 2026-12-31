# ♠ Poker Tournament Timer · Año Nuevo 2027

Reloj de ciegas para la **III Edición del Torneo de Texas Hold'em con Bounty fijo** (1 de enero de 2027).
Página web 100% estática (HTML + CSS + JavaScript, sin dependencias) pensada para proyectarse a pantalla completa.

## Funcionalidades

- **Temporizador** del nivel o descanso en curso dentro de una ficha de póker, con anillo de progreso.
- **Ciegas SB / BB**, siguiente nivel, fase, estado del registro, recompras, tiempo hasta el próximo descanso y tiempo de juego.
- **Fin de nivel**: suena una campana (Web Audio, sin ficheros), el reloj se queda en `00:00` contando la prórroga
  y **espera a que acabe la mano**: se avanza pulsando **Espacio**.
- **Pausa** para imprevistos con **P** (o Enter).
- Aviso suave en el **último minuto**, anuncio por voz opcional (**V**).
- Estado guardado en `localStorage`: si se recarga la página, el reloj sigue donde estaba.
- Cuenta atrás para 2027 en la cabecera y **fuegos artificiales** a medianoche (o con **C** para el campeón).
- Evita que la pantalla se apague (Wake Lock API) y oculta controles y cursor en pantalla completa.

## Controles

| Tecla | Acción |
| --- | --- |
| `Espacio` | Empezar · avanzar al siguiente nivel cuando ha terminado · reanudar |
| `P` / `Enter` | Pausar / reanudar |
| `F` | Pantalla completa |
| `M` / `S` | Silenciar / probar sonido |
| `V` | Anuncio por voz on/off |
| `+` / `−` (o ↑ / ↓) | Sumar / restar 1 minuto |
| `→` / `←` | Saltar al paso siguiente / anterior |
| `R` | Reiniciar el nivel actual |
| `Shift + R` | Reiniciar el torneo completo |
| `T` / `H` | Estructura completa / ayuda |
| `C` | Fuegos artificiales |

> El navegador sólo permite reproducir audio tras una interacción: el primer `Espacio` para empezar ya lo desbloquea.
> Pulsa `S` antes del torneo para comprobar el volumen.

## Estructura

| Paso | Ciegas | Duración | Estado |
| --- | --- | --- | --- |
| Nivel 1 | 50 / 100 | 20 min | Registro Abierto |
| Nivel 2 | 100 / 200 | 20 min | Registro Abierto |
| ☕ Descanso | — | 10 min | Refills |
| Nivel 3 | 200 / 400 | 20 min | Registro Abierto |
| Nivel 4 | 300 / 600 | 20 min | Registro Abierto |
| ☕ Descanso | — | 10 min | Refills |
| Nivel 5 | 400 / 800 | 20 min | Registro Abierto |
| Nivel 6 | 500 / 1.000 | 20 min | Registro Abierto |
| ☕ Descanso | — | 10 min | Refills |
| Nivel 7 | 600 / 1.200 | 20 min | Últimas Recompras |
| Nivel 8 | 800 / 1.600 | 20 min | Últimas Recompras |
| ☕ Descanso | — | 10 min | Refills |
| Nivel 9 | 1.000 / 2.000 | 20 min | Cierre de Caja |
| ◆ Color Up | — | 10 min | Retirada de fichas de 50 y 100 · cierre de recompras |
| Nivel 10+ | 2.000 / 4.000, 4.000 / 8.000… | 20 min | Freezeout (ciegas ×2) |

Todo se configura en [`js/schedule.js`](js/schedule.js) (`CONFIG`): duraciones, ciegas, descansos, precio de recompra…

## Desarrollo

```bash
npm test          # tests de la estructura (node --test, Node 20+)
npm run preview   # http://localhost:4173
```

También funciona abriendo `index.html` directamente en el navegador.

## Despliegue (servidor propio)

Mismo esquema que el portfolio: runner self-hosted de GitHub Actions + Docker Compose + Nginx.

- `Dockerfile` → imagen `nginx:alpine` con los ficheros estáticos y [`nginx.conf`](nginx.conf).
- `docker-compose.yml` → contenedor `poker_timer_web` en el puerto **3001** (el 3000 es del portfolio).
- `.github/workflows/deploySelfHosted.yml` → en cada push a `main`: tests en `ubuntu-latest` y,
  si pasan, `docker compose build && up -d` en el runner `self-hosted` + comprobación de salud.
- `.github/workflows/ci.yml` → tests en PRs y ramas distintas de `main`.

Requisito: que el runner self-hosted esté registrado también para este repositorio
(*Settings → Actions → Runners*) o a nivel de cuenta/organización.

```bash
docker compose up -d --build   # despliegue manual → http://<servidor>:3001
```
