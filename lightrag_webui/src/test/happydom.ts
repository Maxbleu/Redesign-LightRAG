/** Da a las pruebas un navegador simulado (ver bunfig.toml). */
import { GlobalRegistrator } from '@happy-dom/global-registrator'

GlobalRegistrator.register({ url: 'http://localhost:5173/webui/', width: 1280, height: 800 })
