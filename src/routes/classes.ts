import { Router } from 'express'
import { classCreate, classesList, classStudentAdd, classStudentsList } from '../controllers/classesController.js'
import { requireAuth, requireTeacher } from '../middlewares/auth.js'

export const classesRouter = Router()

classesRouter.use(requireAuth, requireTeacher)
classesRouter.get('/', classesList)
classesRouter.post('/', classCreate)
classesRouter.get('/:code/students', classStudentsList)
classesRouter.post('/:code/students', classStudentAdd)
