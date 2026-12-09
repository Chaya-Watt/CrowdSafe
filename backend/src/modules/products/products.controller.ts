import type { RequestHandler } from 'express'
import { getAuthUser } from '../../middlewares/auth.js'
import { getValidated } from '../../middlewares/validate.js'
import { toProductDto, toProductEventDto } from './products.dto.js'
import { listProductsSchema, productIdSchema } from './products.schemas.js'
import * as productsService from './products.service.js'

// GET /api/products
export const list: RequestHandler = async (req, res) => {
  const { query } = getValidated(req, listProductsSchema)
  const { role } = getAuthUser(req)
  const { items, total } = await productsService.listProducts(query, role)
  res.json({
    data: items.map(toProductDto),
    meta: { page: query.page, pageSize: query.pageSize, total },
  })
}

// GET /api/products/:id
export const getById: RequestHandler = async (req, res) => {
  const { params } = getValidated(req, productIdSchema)
  const { product, events, reservedPeak } = await productsService.getProduct(params.id)
  res.json({
    data: { ...toProductDto(product), reservedPeak, events: events.map(toProductEventDto) },
  })
}
