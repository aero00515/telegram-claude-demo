#!/usr/bin/env node
'use strict';

require('dotenv').config();
const config = require('./src/config');
config.validate();

require('./src/poll').start();
