import { Router } from 'express'
import { routeAccessController, routeDetail, routeOffline, routeRemove, routesList, routeUpdate } from '../controllers/routesController.js'

export const routesRouter = Router()

// /:id dinámico al final: el listado no colisiona con el detalle.
routesRouter.get('/', routesList)
routesRouter.get('/:id/directions', routeAccessController)
routesRouter.get('/:id/offline', routeOffline)
routesRouter.get('/:id', routeDetail)
routesRouter.put('/:id', routeUpdate)
routesRouter.delete('/:id', routeRemove)
