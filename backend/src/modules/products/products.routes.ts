import { Router } from 'express'
import { UserRole } from '../../generated/prisma/client.js'
import { auth } from '../../middlewares/auth.js'
import { requireRole } from '../../middlewares/require-role.js'
import { validate } from '../../middlewares/validate.js'
import * as productsController from './products.controller.js'
import {
  availabilitySchema,
  createProductSchema,
  listProductsSchema,
  productIdSchema,
  updateProductSchema,
} from './products.schemas.js'

export const productsRouter = Router()

// Every product route needs a signed-in user; only routes declared below this line are covered.
productsRouter.use(auth)

const adminOnly = requireRole(UserRole.ADMIN)

productsRouter.get('/', validate(listProductsSchema), productsController.list)
productsRouter.post('/', adminOnly, validate(createProductSchema), productsController.create)
// Fixed paths must be registered above /:id, or /:id catches them ("availability" → 400 not a UUID).
productsRouter.get('/availability', validate(availabilitySchema), productsController.availability)
productsRouter.get('/:id', adminOnly, validate(productIdSchema), productsController.getById)
productsRouter.patch('/:id', adminOnly, validate(updateProductSchema), productsController.update)
productsRouter.delete('/:id', adminOnly, validate(productIdSchema), productsController.remove)
