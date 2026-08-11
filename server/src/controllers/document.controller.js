import { asyncHandler } from '../lib/errors.js';
import * as documentService from '../services/document.service.js';

export const list = asyncHandler(async (req, res) => {
  res.json(await documentService.listDocuments({ actor: req.user, query: req.validatedQuery }));
});

export const detail = asyncHandler(async (req, res) => {
  res.json({ document: await documentService.getDocument(req.params.id) });
});

export const create = asyncHandler(async (req, res) => {
  const document = await documentService.createDocument({ actor: req.user, input: req.body });
  res.status(201).json({ document });
});

export const update = asyncHandler(async (req, res) => {
  const document = await documentService.updateDocument({ id: req.params.id, input: req.body });
  res.json({ document });
});

export const remove = asyncHandler(async (req, res) => {
  res.json(await documentService.deleteDocument(req.params.id));
});
