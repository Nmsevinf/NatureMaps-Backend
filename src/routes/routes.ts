import { Router } from 'express'
import { routeAccessController, routeDetail, routeOffline, routesList } from '../controllers/routesController.js'

export const routesRouter = Router()

// /:id dinámico al final: el listado no colisiona con el detalle.
routesRouter.get('/', routesList)
routesRouter.get('/:id/directions', routeAccessController)
routesRouter.get('/:id/offline', routeOffline)
routesRouter.get('/:id', routeDetail)
