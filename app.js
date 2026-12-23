//==================================================================================
// app.js
//
// Contains the Express routing handlers.
//
// - Matteo Amato
//==================================================================================
//==================================================
// MODULE DECLARATIONS
//==================================================
// express
const express = require('express')
// ajv - JSON validation
const ajv_module = require('ajv')
// worker - used to implement data saving thread
const Worker = require("worker_threads").Worker
// multer - used to handle multipart form data (image upload)
const multer  = require('multer')
// crypto - used to handle filename generation
const crypto = require('crypto')
// path - needed to extract the original path when saving with multer
const path = require('path')

//==================================================
// MODULE OBJECT INSTANTIATIONS
//==================================================
// express
const app = express()
// ajv
const ajv = new ajv_module()

//==================================================
// MULTER IMAGE HANDLING
//==================================================

// Valid image extension names
const EXT_NAMES = 
[ 
	".gif",
	".jpeg",
	".jpg",
	".png",
	".webp"
]

// Valid MIME types for image uploads
const IMAGE_MIMES = 
[
	"image/gif", 	// Graphics Interchange Format (GIF)
	"image/jpeg", 	// Joint Photographic Expert Group image (JPEG)
	"image/png", 	// Portable Network Graphics (PNG)
	"image/webp" 	// Web Picture format (WEBP)
]

// Disk storage definition to generate suitable image filename
const storage = multer.diskStorage
(
	{
		destination: './client/images',
		filename: function(req, file, cb)
		{
			crypto.randomBytes
			(
				16, 
				function (err, raw) 
				{
      				if (err) 
						return cb(err)
      				cb(null, file.fieldname + '_' + raw.toString('hex') + path.extname(file.originalname))
				}
			)
		}
	}
)

function image_filter (req, file, cb) 
{
	const ext = path.extname(file.originalname)

	// first pass: check extension
	if (!EXT_NAMES.includes(ext))
	{
		cb(null, false)
		return
	}

	// second pass: check mime type
	if (!IMAGE_MIMES.includes(file.mimetype))
	{
		cb(null, false)
		return
	}

	cb(null, true)
}

// upload dest
const upload = multer
(
	{ 
		storage: storage, 
		limits: { fileSize: 4000000, files: 1 }, 
		fileFilter: image_filter 
	}
)

//==================================================
// EXPRESS HANDLERS
//==================================================
// set up static dependency resolution
app.use(express.static("client"))

// expect JSON for all incoming requests
app.use(express.json())

//==================================================
// GLOBALS
//==================================================
// pen array, sorted by ID
let pens = []
// refill array, sorted by ID
let refills = []

// Highest pen ID in use. Used to generate successive IDs.
let max_pen_id;
// Highest refill ID in use. Used to generate successive IDs.
let max_refill_id;

//==================================================
// STARTUP
//==================================================
const DataSaver = new Worker("./database.js")

// Callback set by external code, called when the initial load completes
let loader_callback = () => {}

function start_server(callback)
{
	loader_callback = callback
	DataSaver.postMessage({"operation": "load"})
}

DataSaver.on("message", (msg) => {
	switch (msg.operation)
	{
		case "load":
			on_data_loaded(msg)
			break
		default:
			console.log(`Unhandled operation ${msg.operation}`)
	}
})

function on_data_loaded(msg)
{
	pens = msg.pens
	max_pen_id = msg.max_pen_id
	refills = msg.refills
	max_refill_id = msg.max_refill_id

	// Create the relationship linkages
	for (link of msg.link_table)
	{
		pen = pens.find(elem => elem.id == link.pen_id)
		refill = refills.find(elem => elem.id == link.refill_id)

		if (typeof pen === 'undefined' || typeof refill === 'undefined')
			continue;

		// Create the arrays as needed
		if (!Object.hasOwn(pen, 'refill_ids'))
			pen.refill_ids = []

		if (!Object.hasOwn(refill, 'pen_ids'))
			refill.pen_ids = []

		pen.refill_ids.push(link.refill_id)
		refill.pen_ids.push(link.pen_id)
	}

	console.log(`Loaded ${pens.length} pen(s), ${refills.length} refill(s) and ${msg.link_table.length} link table entries.`)

	loader_callback()
}

//==================================================
// JSON VALIDATORS
//==================================================
let pen_schema = {
	type: "object",
	properties:
	{
		name: {type: "string"},
		type: {type: "string"}//,
		//price: {type: "integer"}, // represent as £*pp
		//width: {type: "integer"},
		//colour: {type: "string"},
	},
	required: ["name", "type"], // "width", "colour"],
	additionalProperties: true
}

const pen_validator = ajv.compile(pen_schema)

let refill_schema = {
	type: "object",
	properties:
	{
		name: {type: "string"},
		type: {type: "string"},
		price: {type: "integer"}, // represent as £*pp
		width: {type: "integer"},
		colour: {type: "string"},
	},
	required: ["id", "name", "price", "width", "colour"],
	additionalProperties: true
}

const refill_validator = ajv.compile(refill_schema)

//==================================================
// UTILITY FUNCTIONS
//==================================================

function validate_element_id_from_request(req, resp, max_id)
{
	let id = parseInt(req.params.id, 10)

	// check whether integral ID was supplied
	if (isNaN(id))
	{
		resp.status(400).json({"error": `Bad request: ${req.params.id} is not a valid element ID.`})
		return
	}

	// check whether ID could ever been allocated
	// this is NOT a definitive check - we do not decrement the max ID at runtime
	if (id > max_id)
	{
		resp.status(404).json({"error": `Not Found: No element with ID ${id} exists.`})
		return
	}

	return id
}

function index_of_element_from_request(req, resp, arr, max_id)
{
	id = validate_element_id_from_request(req, resp, max_id)

	if (typeof id === 'undefined')
		return -1

	return arr.findIndex(elem => elem.id === id)
}

function get_element_from_request(req, resp, arr, max_id)
{
	id = validate_element_id_from_request(req, resp, max_id)

	if (typeof id === 'undefined')
		return

	// look up the element at this offset
	let elem = arr.find(elem => elem.id == id)

	// a type of "undefined" means not found
	if (typeof elem === 'undefined')
	{
		resp.status(404).json({"error": `Not Found: No element with ID ${id} exists.`})
		return
	}

	return elem
}

function delete_element_from_request(req, resp, arr, max_id)
{
	let delete_index = index_of_element_from_request(req, resp, arr, max_id)

	if (delete_index == -1)
		return

	// we use "splice" rather than pop and swap here to maintain the order, 
	// so that we don't have to manually sort the list when it's replicated
	removed = arr.splice(delete_index, 1)

	return removed[0]
}

//==================================================
// EXPRESS HTTP HANDLERS - PENS
//==================================================

/// <summary>GET handler for the list of all pens.
/// Simply replies with the JSON array of all pens.</summary>
app.get("/pens/list", (req, resp) => {
	resp.json(pens)
})

/// <summary>GET handler for single pen requests. Expects a numerical ID for a pen.
/// Replies with the JSON object corresponding to the pen with the sent ID, or else an appropriate error code and message.</summary>
/// <param="req">Client request.</param>
/// <param="resp">Server response structure.</param>
app.get("/pens/:id", (req, resp) => {
	let pen = get_element_from_request(req, resp, pens, max_pen_id)

	if (pen !== 'undefined')
		resp.json(pen)
});

/// <summary>POST handler for creating a new pen.</summary>
app.post("/pens/new", upload.single('pen_image'), (req, resp) => {
	
	console.log(`POST: /pens/new: image filename: ${req.file.filename}, pen: ${req.body.pen}`)

	pen_json = JSON.parse(req.body.pen)

	// check we have a valid pen
	if (!pen_validator(pen_json))
	{
		resp.status(400).json({"error": `Bad request: Your submission was not a valid pen.`})
		console.log(pen_validator.errors)
		return
	}

	pen_json.id = ++max_pen_id
	pen_json.image_filename = req.file.filename

	pens.push(pen_json)

	console.log(`Saving ${pen_json.name} with ID ${pen_json.id}...`)

	// save to persistent storage
	DataSaver.postMessage({"operation": "new_pen", "element": structuredClone(pens[pens.length-1])})

	resp.json({"success":`Added the ${pen_json.name} as ID ${max_pen_id}.`})
})

/// <summary>DELETE handler for removing a pen.</summary>
app.delete("/pens/delete/:id", (req, resp) => {
	let pen = delete_element_from_request(req, resp, pens, max_pen_id)	

	// nothing was deleted
	if (pen === 'undefined')
		return

	// handle linkages
	if (Object.hasOwn(removed, 'refill_ids'))
	{
		// remove any entity links
		for (refill of refills)
		{
			if (!pen.refill_ids.includes(refill.id))
				continue // current refill wasn't linked to the removed pen

			// remove the pen from the refill
			index = refills.pen_ids.findIndex(id => id === pen.id)

			if (index != -1)
				refills.pen_ids.splice(index, 1)

			// remove the refill from the pen
			index = pen.refill_ids.findIndex(id => id === removed.id)

			if (index != -1)
				pen.refill_ids.splice(index, 1)
		}
	}

	// delete from persistent storage
	DataSaver.postMessage({"operation": "delete_pen", "id": pen.id})
	resp.json(pen)
})

//==================================================
// EXPRESS HTTP HANDLERS - REFILLS
//==================================================

/// <summary>GET handler for the list of all refills.
/// Simply replies with the JSON array of all refills.</summary>
app.get("/refills/list", (req, resp) => {
	resp.json(refills)
})

/// <summary>GET handler for single refill requests. Expects a numerical ID for a refill.
/// Replies with the JSON object corresponding to the refill with the sent ID, or else an appropriate error code and message.</summary>
/// <param="req">Client request.</param>
/// <param="resp">Server response structure.</param>
app.get("/refills/:id", (req, resp) => {
	let refill = get_element_from_request(req, resp, refills, max_refill_id)

	if (refill !== 'undefined')
		resp.json(refill)
});

/// <summary>POST handler for creating a new refill.</summary>
app.post("/refills/new", upload.single('refill_image'), (req, resp) => {

	refill_json = JSON.parse(req.body.refill)

	// check we have a valid refill
	if (!refill_validator(refill_json))
	{
		resp.status(400).json({"error": `Bad request: Your submission was not a valid refill.`})
		return
	}

	refill_json.id = ++max_refill_id
	refill_json.image_filename = req.file.filename

	refill_schema.push(refill_json)

	// save to persistent storage
	DataSaver.postMessage({"operation": "new_refill", "element": refills[refills.length-1]})

	resp.json({"success":`Added the ${rrefill_json.name} as ID ${max_refill_id}.`})
})

/// <summary>DELETE handler for removing a refill.</summary>
app.delete("/refills/delete/:id", (req, resp) => {
	let refill = delete_element_from_request(req, resp, refills, max_refill_id)	

	if (refill === 'undefined')
		return

	if (Object.hasOwn(removed, 'pen_ids'))
	{
		// remove any entity links
		for (pen of pens)
		{
			if (!refill.pen_ids.includes(pen.id))
				continue // not a refill for this pen

			// remove the refill from the pen
			index = pen.refill_ids.findIndex(id => id === removed.id)

			if (index != -1)
				pen.refill_ids.splice(index, 1)

			// remove the pen from the refill
			index = refill.pen_ids.findIndex(id => id === pen.id)

			if (index != -1)
				refill.pen_ids.splice(index, 1)
		}
	}

	// delete from persistent storage
	DataSaver.postMessage({"operation": "delete_refill", "id": removed.id})
	resp.json(refill)
})

module.exports = { app, start_server }