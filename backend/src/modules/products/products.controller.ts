import type { RequestHandler } from 'express'
import { getAuthUser } from '../../middlewares/auth.js'
import { getValidated } from '../../middlewares/validate.js'
import { toProductDto, toProductEventDto } from './products.dto.js'
import {
  availabilitySchema,
  createProductSchema,
  listProductsSchema,
  productIdSchema,
  updateProductSchema,
} from './products.schemas.js'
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

// GET /api/products/availability
export const availability: RequestHandler = async (req, res) => {
  const { query } = getValidated(req, availabilitySchema)
  const { availability, window } = await productsService.getAvailability(query)
  // meta = the reservation window the numbers were computed for, so the form can show it.
  res.json({ data: availability, meta: window })
}

// GET /api/products/:id
export const getById: RequestHandler = async (req, res) => {
  const { params } = getValidated(req, productIdSchema)
  const { product, events, reservedPeak } = await productsService.getProduct(params.id)
  res.json({
    data: { ...toProductDto(product), reservedPeak, events: events.map(toProductEventDto) },
  })
}

// POST /api/products
export const create: RequestHandler = async (req, res) => {
  const { body } = getValidated(req, createProductSchema)
  const product = await productsService.createProduct(body)
  res.status(201).json({ data: toProductDto(product) })
}

// PATCH /api/products/:id
export const update: RequestHandler = async (req, res) => {
  const { params, body } = getValidated(req, updateProductSchema)
  const product = await productsService.updateProduct(params.id, body)
  res.json({ data: toProductDto(product) })
}

// DELETE /api/products/:id (soft delete)
export const remove: RequestHandler = async (req, res) => {
  const { params } = getValidated(req, productIdSchema)
  await productsService.deactivateProduct(params.id)
  res.status(204).end()
}
