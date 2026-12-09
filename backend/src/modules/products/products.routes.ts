import { Router } from 'express'
import { UserRole } from '../../generated/prisma/client.js'
import { auth } from '../../middlewares/auth.js'
import { requireRole } from '../../middlewares/require-role.js'
import { validate } from '../../middlewares/validate.js'
import * as productsController from './products.controller.js'
import { listProductsSchema, productIdSchema } from './products.schemas.js'

export const productsRouter = Router()

// Every product route needs a signed-in user; only routes declared below this line are covered.
productsRouter.use(auth)

productsRouter.get('/', validate(listProductsSchema), productsController.list)
// Fixed paths such as /availability (Step 4) must be registered above /:id, or /:id catches them.
productsRouter.get(
  '/:id',
  requireRole(UserRole.ADMIN),
  validate(productIdSchema),
  productsController.getById,
)
