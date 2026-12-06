import { Router } from 'express'
import {
  classCreate, classesDashboard, classQuestionCreate, classTestGet, classTestSave, classesList, classResultsGet, classStudentAdd, classStudentRemove,
  classStudentsBulk, classStudentsList, classUpdate,
} from '../controllers/classesController.js'
import { requireAuth, requireTeacher } from '../middlewares/auth.js'

export const classesRouter = Router()

classesRouter.use(requireAuth, requireTeacher)
classesRouter.get('/', classesList)
classesRouter.post('/', classCreate)
// Antes de '/:code' para que «dashboard» no se lea como un código de clase.
classesRouter.get('/dashboard', classesDashboard)
classesRouter.patch('/:code', classUpdate)
classesRouter.get('/:code/results', classResultsGet)
classesRouter.get('/:code/test', classTestGet)
classesRouter.put('/:code/test', classTestSave)
classesRouter.post('/:code/questions', classQuestionCreate)
classesRouter.get('/:code/students', classStudentsList)
classesRouter.post('/:code/students', classStudentAdd)
classesRouter.post('/:code/students/bulk', classStudentsBulk)
classesRouter.delete('/:code/students/:id', classStudentRemove)
