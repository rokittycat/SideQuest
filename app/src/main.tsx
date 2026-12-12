import { loadEdition } from '@map/core/data.js'

loadEdition('nibiru').then((ed) => {
  document.getElementById('root')!.textContent = `${ed.places.length} places`
})
